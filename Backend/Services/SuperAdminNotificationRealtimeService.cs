using System;
using System.Collections.Concurrent;
using System.Threading;
using System.Threading.Tasks;
using HMS.Hubs;
using HMS.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Logging;

namespace HMS.Services;

/// <summary>
/// Pushes verified, post-commit Super Admin notification events over SignalR
/// exclusively to authenticated PlatformSuperAdmin groups with duplicate-event suppression.
/// </summary>
public interface ISuperAdminNotificationPublisher
{
    int ActiveConnectionCount { get; }
    void TrackConnection(string connectionId, long userId);
    void UntrackConnection(string connectionId);
    Task PublishNotificationCreatedAsync(PlatformNotification notification, CancellationToken cancellationToken = default);
    Task PublishNotificationReadAsync(PlatformNotification notification, CancellationToken cancellationToken = default);
    Task PublishNotificationArchivedAsync(PlatformNotification notification, CancellationToken cancellationToken = default);
    Task PublishNotificationsAllReadAsync(long? actorUserId, long? organizationId, int updatedCount, int unreadCount, CancellationToken cancellationToken = default);
}

public class SuperAdminNotificationRealtimeService : ISuperAdminNotificationPublisher
{
    public const string PlatformAdminsGroup = "platform-super-admins";
    private const string UserGroupPrefix = "super-admin-user:";
    private static readonly TimeSpan DedupeWindow = TimeSpan.FromSeconds(15);

    private readonly IHubContext<SuperAdminNotificationHub> _hubContext;
    private readonly ILogger<SuperAdminNotificationRealtimeService> _logger;
    private readonly ConcurrentDictionary<string, long> _connections = new();
    private readonly ConcurrentDictionary<string, DateTime> _recentEventIds = new();

    public SuperAdminNotificationRealtimeService(
        IHubContext<SuperAdminNotificationHub> hubContext,
        ILogger<SuperAdminNotificationRealtimeService> logger)
    {
        _hubContext = hubContext;
        _logger = logger;
    }

    public int ActiveConnectionCount => _connections.Count;

    public static string GetUserGroupName(long userId) => $"{UserGroupPrefix}{userId}";

    public void TrackConnection(string connectionId, long userId)
    {
        if (!string.IsNullOrWhiteSpace(connectionId) && userId > 0)
        {
            _connections[connectionId] = userId;
        }
    }

    public void UntrackConnection(string connectionId)
    {
        if (!string.IsNullOrWhiteSpace(connectionId))
        {
            _connections.TryRemove(connectionId, out _);
        }
    }

    public Task PublishNotificationCreatedAsync(PlatformNotification notification, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationCreated", notification, cancellationToken);

    public Task PublishNotificationReadAsync(PlatformNotification notification, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationRead", notification, cancellationToken);

    public Task PublishNotificationArchivedAsync(PlatformNotification notification, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationArchived", notification, cancellationToken);

    public async Task PublishNotificationsAllReadAsync(
        long? actorUserId,
        long? organizationId,
        int updatedCount,
        int unreadCount,
        CancellationToken cancellationToken = default)
    {
        if (updatedCount <= 0)
        {
            return;
        }

        DateTime now = DateTime.UtcNow;
        string eventId = $"NotificationsAllRead:{actorUserId ?? 0}:{organizationId ?? 0}:{updatedCount}:{unreadCount}:{now.Ticks / TimeSpan.TicksPerSecond}";
        if (!TryAcquireEventSlot(eventId, now))
        {
            return;
        }

        var payload = new
        {
            eventId,
            eventType = "NotificationsAllRead",
            actorUserId,
            organizationId,
            updatedCount,
            unreadCount,
            timestamp = now
        };

        try
        {
            await _hubContext.Clients.Group(PlatformAdminsGroup).SendAsync("NotificationsAllRead", payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Non-fatal SignalR dispatch failure for NotificationsAllRead.");
        }
    }

    private async Task PublishNotificationEventAsync(
        string eventType,
        PlatformNotification notification,
        CancellationToken cancellationToken)
    {
        if (notification == null || notification.NotificationId <= 0)
        {
            return;
        }

        DateTime utcStamp = notification.UpdatedAt != default ? notification.UpdatedAt : DateTime.UtcNow;
        string eventId = $"{eventType}:{notification.NotificationId}:{utcStamp.Ticks}";
        if (!TryAcquireEventSlot(eventId, DateTime.UtcNow))
        {
            return;
        }

        string targetGroup = notification.TargetUserId.HasValue
            ? GetUserGroupName(notification.TargetUserId.Value)
            : PlatformAdminsGroup;

        object payload = new
        {
            eventId,
            eventType,
            timestamp = DateTime.UtcNow,
            notification = BuildSafeNotificationProjection(notification)
        };

        try
        {
            await _hubContext.Clients.Group(targetGroup).SendAsync(eventType, payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Non-fatal SignalR dispatch failure for {EventType} notification #{NotificationId}.", eventType, notification.NotificationId);
        }
    }

    private static object BuildSafeNotificationProjection(PlatformNotification n)
    {
        return new
        {
            id = n.NotificationId,
            notificationId = n.NotificationId,
            scope = n.Scope,
            organizationId = n.OrganizationId,
            organizationName = n.Organization?.Name ?? (n.OrganizationId.HasValue ? $"Organization #{n.OrganizationId.Value}" : "Platform"),
            targetUserId = n.TargetUserId,
            title = n.Title,
            message = n.Message,
            category = n.Category,
            severity = n.Severity,
            status = n.Status,
            isRead = string.Equals(n.Status, "Read", StringComparison.OrdinalIgnoreCase),
            isArchived = string.Equals(n.Status, "Archived", StringComparison.OrdinalIgnoreCase),
            actionModule = n.ActionModule ?? "",
            actionRecordId = n.ActionRecordId,
            dedupeKey = n.DedupeKey ?? "",
            readAt = n.ReadAt,
            archivedAt = n.ArchivedAt,
            createdAt = n.CreatedAt,
            updatedAt = n.UpdatedAt
        };
    }

    private bool TryAcquireEventSlot(string eventId, DateTime utcNow)
    {
        if (_recentEventIds.Count > 500)
        {
            foreach (var entry in _recentEventIds)
            {
                if (utcNow - entry.Value > DedupeWindow)
                {
                    _recentEventIds.TryRemove(entry.Key, out _);
                }
            }
        }

        if (_recentEventIds.TryGetValue(eventId, out DateTime seenAt) && utcNow - seenAt <= DedupeWindow)
        {
            return false;
        }

        _recentEventIds[eventId] = utcNow;
        return true;
    }
}
