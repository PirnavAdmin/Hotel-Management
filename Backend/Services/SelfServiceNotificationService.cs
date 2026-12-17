using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using HMS.Hubs;
using HMS.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HMS.Services;

public sealed class SelfServiceReadyNotificationResult
{
    public long OrderId { get; set; }
    public string OrderNumber { get; set; } = string.Empty;
    public long BranchId { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerPhone { get; set; }
    public string Message { get; set; } = string.Empty;
    public bool SmsDispatched { get; set; }
    public bool EmailDispatched { get; set; }
    public string Channel { get; set; } = "realtime";
    public string StatusMessage { get; set; } = string.Empty;
    public DateTime SentAt { get; set; } = DateTime.UtcNow;
}

public interface ISelfServiceNotificationService
{
    Task<SelfServiceReadyNotificationResult> NotifyOrderReadyAsync(
        Order order,
        string? restaurantName = null,
        CancellationToken cancellationToken = default);
}

public class SelfServiceNotificationService : ISelfServiceNotificationService
{
    private readonly IConfiguration _configuration;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IEmailService? _emailService;
    private readonly IHubContext<PosHub> _hubContext;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly ILogger<SelfServiceNotificationService> _logger;

    public SelfServiceNotificationService(
        IConfiguration configuration,
        IHttpClientFactory httpClientFactory,
        IHubContext<PosHub> hubContext,
        IRealtimeSyncService realtimeSync,
        ILogger<SelfServiceNotificationService> logger,
        IEmailService? emailService = null)
    {
        _configuration = configuration;
        _httpClientFactory = httpClientFactory;
        _hubContext = hubContext;
        _realtimeSync = realtimeSync;
        _logger = logger;
        _emailService = emailService;
    }

    public async Task<SelfServiceReadyNotificationResult> NotifyOrderReadyAsync(
        Order order,
        string? restaurantName = null,
        CancellationToken cancellationToken = default)
    {
        var brand = string.IsNullOrWhiteSpace(restaurantName) ? "Restaurant POS" : restaurantName.Trim();
        var customerName = string.IsNullOrWhiteSpace(order.CustomerName) ? "Guest" : order.CustomerName.Trim();
        var cleanPhone = NormalizePhone(order.CustomerPhone);
        var orderNo = string.IsNullOrWhiteSpace(order.OrderNumber) ? $"ORD-{order.Id}" : order.OrderNumber.Trim();
        var branchId = order.BranchId ?? (order.OutletId > 0 ? order.OutletId : 1);

        var message = $"Hello {customerName}, your Self-Service order {orderNo} is READY for pickup! Please collect it from the counter. - {brand}";

        var result = new SelfServiceReadyNotificationResult
        {
            OrderId = order.Id,
            OrderNumber = orderNo,
            BranchId = branchId,
            CustomerName = order.CustomerName,
            CustomerPhone = cleanPhone ?? order.CustomerPhone,
            Message = message,
            SentAt = DateTime.UtcNow
        };

        // 1. Dispatch SMS if an external SMS gateway is configured (Twilio / Fast2SMS / Webhook)
        if (!string.IsNullOrWhiteSpace(cleanPhone))
        {
            var smsOutcome = await TrySendSmsAsync(cleanPhone, message, order, brand, cancellationToken);
            result.SmsDispatched = smsOutcome.Sent;
            result.StatusMessage = smsOutcome.Detail;
            result.Channel = smsOutcome.Sent ? smsOutcome.Channel : "in-app+realtime";
        }
        else
        {
            result.StatusMessage = "No customer phone number on order; sent live in-app ready notification.";
            result.Channel = "in-app+realtime";
        }

        // 2. Dispatch email notification if customer email is available
        if (!string.IsNullOrWhiteSpace(order.CustomerEmail) && _emailService != null)
        {
            try
            {
                await _emailService.SendEmailAsync(
                    order.CustomerEmail.Trim(),
                    $"{brand} - Order {orderNo} is Ready for Pickup!",
                    $"<p>Hello <strong>{System.Net.WebUtility.HtmlEncode(customerName)}</strong>,</p><p>Your Self-Service order <strong>{System.Net.WebUtility.HtmlEncode(orderNo)}</strong> is <strong>READY</strong> for pickup at the counter.</p><p>— {System.Net.WebUtility.HtmlEncode(brand)}</p>",
                    message);
                result.EmailDispatched = true;
            }
            catch (Exception exEmail)
            {
                _logger.LogWarning(exEmail, "Failed sending SelfService ready email for order {OrderId}", order.Id);
            }
        }

        // 3. Always broadcast real-time SignalR & SSE notification to Customer Kiosk & Admin
        try
        {
            await _hubContext.Clients.All.SendAsync("SelfServiceOrderReady", result, cancellationToken);
            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "selfservice:orderReady",
                Module = "SelfService",
                Action = "orderReady",
                BranchId = branchId,
                RecordId = order.Id.ToString(),
                Data = result
            });
        }
        catch (Exception exRt)
        {
            _logger.LogWarning(exRt, "Failed broadcasting SelfServiceOrderReady for order {OrderId}", order.Id);
        }

        return result;
    }

    private async Task<(bool Sent, string Channel, string Detail)> TrySendSmsAsync(
        string phone,
        string message,
        Order order,
        string brand,
        CancellationToken ct)
    {
        var provider = (_configuration["SmsSettings:Provider"] ?? Environment.GetEnvironmentVariable("SMS_PROVIDER") ?? "").Trim();
        var webhookUrl = (_configuration["SmsSettings:WebhookUrl"] ?? Environment.GetEnvironmentVariable("SMS_WEBHOOK_URL") ?? "").Trim();

        try
        {
            if (string.Equals(provider, "Twilio", StringComparison.OrdinalIgnoreCase))
            {
                var sid = (_configuration["SmsSettings:TwilioAccountSid"] ?? Environment.GetEnvironmentVariable("TWILIO_ACCOUNT_SID") ?? "").Trim();
                var token = (_configuration["SmsSettings:TwilioAuthToken"] ?? Environment.GetEnvironmentVariable("TWILIO_AUTH_TOKEN") ?? "").Trim();
                var from = (_configuration["SmsSettings:TwilioFromNumber"] ?? Environment.GetEnvironmentVariable("TWILIO_FROM_NUMBER") ?? "").Trim();
                if (!string.IsNullOrWhiteSpace(sid) && !string.IsNullOrWhiteSpace(token) && !string.IsNullOrWhiteSpace(from))
                {
                    var client = _httpClientFactory.CreateClient();
                    var authBytes = Encoding.ASCII.GetBytes($"{sid}:{token}");
                    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(authBytes));
                    var form = new FormUrlEncodedContent(new[]
                    {
                        new KeyValuePair<string, string>("To", phone.StartsWith("+") ? phone : $"+91{phone}"),
                        new KeyValuePair<string, string>("From", from),
                        new KeyValuePair<string, string>("Body", message)
                    });
                    var resp = await client.PostAsync($"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json", form, ct);
                    if (resp.IsSuccessStatusCode)
                    {
                        return (true, "sms:twilio", $"Ready SMS sent to {phone} via Twilio.");
                    }
                    var errBody = await resp.Content.ReadAsStringAsync(ct);
                    _logger.LogWarning("Twilio SMS failed ({Status}): {Body}", resp.StatusCode, errBody);
                    return (false, "in-app+realtime", $"Twilio SMS error ({resp.StatusCode}); live in-app ready alert sent.");
                }
            }

            if (string.Equals(provider, "Fast2SMS", StringComparison.OrdinalIgnoreCase))
            {
                var apiKey = (_configuration["SmsSettings:Fast2SmsApiKey"] ?? Environment.GetEnvironmentVariable("FAST2SMS_API_KEY") ?? "").Trim();
                if (!string.IsNullOrWhiteSpace(apiKey))
                {
                    var digits = Regex.Replace(phone, @"\D", "");
                    if (digits.Length > 10 && digits.StartsWith("91")) digits = digits[2..];
                    var client = _httpClientFactory.CreateClient();
                    client.DefaultRequestHeaders.TryAddWithoutValidation("authorization", apiKey);
                    var payload = JsonSerializer.Serialize(new
                    {
                        route = "q",
                        message,
                        language = "english",
                        flash = 0,
                        numbers = digits
                    });
                    var resp = await client.PostAsync(
                        "https://www.fast2sms.com/dev/bulkV2",
                        new StringContent(payload, Encoding.UTF8, "application/json"),
                        ct);
                    if (resp.IsSuccessStatusCode)
                    {
                        return (true, "sms:fast2sms", $"Ready SMS sent to {phone} via Fast2SMS.");
                    }
                    _logger.LogWarning("Fast2SMS failed ({Status})", resp.StatusCode);
                    return (false, "in-app+realtime", $"Fast2SMS error ({resp.StatusCode}); live in-app ready alert sent.");
                }
            }

            if (string.Equals(provider, "MSG91", StringComparison.OrdinalIgnoreCase))
            {
                var authKey = (_configuration["SmsSettings:Msg91AuthKey"] ?? Environment.GetEnvironmentVariable("MSG91_AUTH_KEY") ?? "").Trim();
                var templateId = (_configuration["SmsSettings:Msg91TemplateId"] ?? Environment.GetEnvironmentVariable("MSG91_TEMPLATE_ID") ?? "").Trim();
                var senderId = (_configuration["SmsSettings:Msg91SenderId"] ?? Environment.GetEnvironmentVariable("MSG91_SENDER_ID") ?? "RSTPOS").Trim();
                if (!string.IsNullOrWhiteSpace(authKey) && !string.IsNullOrWhiteSpace(templateId))
                {
                    var digits = Regex.Replace(phone, @"\D", "");
                    if (digits.Length == 10) digits = "91" + digits;
                    var client = _httpClientFactory.CreateClient();
                    client.DefaultRequestHeaders.TryAddWithoutValidation("authkey", authKey);
                    var payload = JsonSerializer.Serialize(new
                    {
                        template_id = templateId,
                        sender = senderId,
                        short_url = "0",
                        mobiles = digits,
                        var1 = order.CustomerName ?? "Guest",
                        var2 = order.OrderNumber
                    });
                    var resp = await client.PostAsync(
                        "https://control.msg91.com/api/v5/flow/",
                        new StringContent(payload, Encoding.UTF8, "application/json"),
                        ct);
                    if (resp.IsSuccessStatusCode)
                    {
                        return (true, "sms:msg91", $"Ready SMS sent to {phone} via MSG91.");
                    }
                    _logger.LogWarning("MSG91 SMS failed ({Status})", resp.StatusCode);
                    return (false, "in-app+realtime", $"MSG91 SMS error ({resp.StatusCode}); live in-app ready alert sent.");
                }
            }

            if (!string.IsNullOrWhiteSpace(webhookUrl))
            {
                var client = _httpClientFactory.CreateClient();
                var payload = JsonSerializer.Serialize(new
                {
                    phone,
                    message,
                    orderId = order.Id,
                    orderNumber = order.OrderNumber,
                    customerName = order.CustomerName,
                    restaurantName = brand
                });
                var resp = await client.PostAsync(webhookUrl, new StringContent(payload, Encoding.UTF8, "application/json"), ct);
                if (resp.IsSuccessStatusCode)
                {
                    return (true, "sms:webhook", $"Ready notification sent to {phone} via configured SMS webhook.");
                }
                _logger.LogWarning("SMS webhook failed ({Status})", resp.StatusCode);
                return (false, "in-app+realtime", $"SMS webhook error ({resp.StatusCode}); live in-app ready alert sent.");
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "SMS dispatch failed for order {OrderId}", order.Id);
            return (false, "in-app+realtime", "SMS gateway request failed; live in-app ready alert sent.");
        }

        _logger.LogInformation(
            "SelfService order {OrderNumber} is Ready. Phone {Phone} ready message prepared (no external SMS provider configured in SmsSettings).",
            order.OrderNumber,
            phone);
        return (false, "in-app+realtime", $"Ready alert sent in-app for {phone}. Configure SmsSettings (Twilio/Fast2SMS/Webhook) for carrier SMS.");
    }

    private static string? NormalizePhone(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var trimmed = raw.Trim();
        var cleaned = Regex.Replace(trimmed, @"[^\d+]", "");
        return cleaned.Length >= 8 ? cleaned : null;
    }
}
