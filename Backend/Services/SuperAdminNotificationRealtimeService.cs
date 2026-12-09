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
/// exclusively to authenticated PlatformSuperAdmin groups with duplicate-event suppression
/// and active session eviction on revocation/expiry.
/// </summary>
public interface ISuperAdminNotificationPublisher
{
    int ActiveConnectionCount { get; }
    void TrackConnection(string connectionId, long userId);
    void TrackConnection(string connectionId, long userId, string? sessionKey, DateTime? expiresAtUtc, Action? abortAction = null) =>
        TrackConnection(connectionId, userId);
    void UntrackConnection(string connectionId);
    Task RevokeSessionConnectionsAsync(string sessionKey, string reason = "Session revoked.", CancellationToken cancellationToken = default) =>
        Task.CompletedTask;
    Task RevokeUserConnectionsAsync(long userId, string? excludeSessionKey = null, string reason = "User sessions revoked.", CancellationToken cancellationToken = default) =>
        Task.CompletedTask;
    Task PublishNotificationCreatedAsync(PlatformNotification notification, CancellationToken cancellationToken = default);
    Task PublishNotificationReadAsync(PlatformNotification notification, CancellationToken cancellationToken = default);
    Task PublishNotificationArchivedAsync(PlatformNotification notification, CancellationToken cancellationToken = default);
    Task PublishNotificationArchivedAsync(PlatformNotification notification, bool wasUnread, CancellationToken cancellationToken = default) =>
        PublishNotificationArchivedAsync(notification, cancellationToken);
    Task PublishNotificationsAllReadAsync(long? actorUserId, long? organizationId, int updatedCount, int unreadCount, CancellationToken cancellationToken = default);
    Task PublishNotificationsAllReadAsync(
        long? actorUserId,
        long? organizationId,
        int updatedCount,
        int unreadCount,
        string? scope,
        string? category,
        string? severity,
        bool userTargetedOnly,
        CancellationToken cancellationToken = default) =>
        PublishNotificationsAllReadAsync(actorUserId, organizationId, updatedCount, unreadCount, cancellationToken);
}

public class SuperAdminNotificationRealtimeService : ISuperAdminNotificationPublisher
{
    public const string PlatformAdminsGroup = "platform-super-admins";
    private const string UserGroupPrefix = "super-admin-user:";
    private static readonly TimeSpan DedupeWindow = TimeSpan.FromSeconds(15);

    private sealed record ConnectionEntry(
        string ConnectionId,
        long UserId,
        string? SessionKey,
        DateTime? ExpiresAtUtc,
        Action? AbortAction);

    private readonly IHubContext<SuperAdminNotificationHub> _hubContext;
    private readonly ILogger<SuperAdminNotificationRealtimeService> _logger;
    private readonly ConcurrentDictionary<string, ConnectionEntry> _connections = new();
    private readonly ConcurrentDictionary<string, DateTime> _recentEventIds = new();
    private readonly object _dedupeLock = new();

    public SuperAdminNotificationRealtimeService(
        IHubContext<SuperAdminNotificationHub> hubContext,
        ILogger<SuperAdminNotificationRealtimeService> logger)
    {
        _hubContext = hubContext;
        _logger = logger;
    }

    public int ActiveConnectionCount => _connections.Count;

    public static string GetUserGroupName(long userId) => $"{UserGroupPrefix}{userId}";

    public void TrackConnection(string connectionId, long userId) =>
        TrackConnection(connectionId, userId, null, null, null);

    public void TrackConnection(string connectionId, long userId, string? sessionKey, DateTime? expiresAtUtc, Action? abortAction = null)
    {
        if (!string.IsNullOrWhiteSpace(connectionId) && userId > 0)
        {
            string? cleanSid = string.IsNullOrWhiteSpace(sessionKey) ? null : sessionKey.Trim();
            _connections[connectionId] = new ConnectionEntry(connectionId, userId, cleanSid, expiresAtUtc, abortAction);
        }
    }

    public void UntrackConnection(string connectionId)
    {
        if (!string.IsNullOrWhiteSpace(connectionId))
        {
            _connections.TryRemove(connectionId, out _);
        }
    }

    public async Task RevokeSessionConnectionsAsync(string sessionKey, string reason = "Session revoked.", CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(sessionKey))
        {
            return;
        }

        string cleanSid = sessionKey.Trim();
        foreach (var entry in _connections.Values)
        {
            if (string.Equals(entry.SessionKey, cleanSid, StringComparison.Ordinal))
            {
                await EvictConnectionAsync(entry, reason, cancellationToken);
            }
        }
    }

    public async Task RevokeUserConnectionsAsync(long userId, string? excludeSessionKey = null, string reason = "User sessions revoked.", CancellationToken cancellationToken = default)
    {
        if (userId <= 0)
        {
            return;
        }

        string? keepSid = string.IsNullOrWhiteSpace(excludeSessionKey) ? null : excludeSessionKey.Trim();
        foreach (var entry in _connections.Values)
        {
            if (entry.UserId == userId &&
                (keepSid == null || !string.Equals(entry.SessionKey, keepSid, StringComparison.Ordinal)))
            {
                await EvictConnectionAsync(entry, reason, cancellationToken);
            }
        }
    }

    private async Task PruneExpiredConnectionsAsync(CancellationToken cancellationToken)
    {
        DateTime utcNow = DateTime.UtcNow;
        foreach (var entry in _connections.Values)
        {
            if (entry.ExpiresAtUtc.HasValue && entry.ExpiresAtUtc.Value <= utcNow)
            {
                await EvictConnectionAsync(entry, "JWT session expired.", cancellationToken);
            }
        }
    }

    private async Task EvictConnectionAsync(ConnectionEntry entry, string reason, CancellationToken cancellationToken)
    {
        _connections.TryRemove(entry.ConnectionId, out _);

        try
        {
            await _hubContext.Groups.RemoveFromGroupAsync(entry.ConnectionId, PlatformAdminsGroup, cancellationToken);
            await _hubContext.Groups.RemoveFromGroupAsync(entry.ConnectionId, GetUserGroupName(entry.UserId), cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Non-fatal group cleanup failure while evicting connection {ConnectionId}.", entry.ConnectionId);
        }

        try
        {
            await _hubContext.Clients.Client(entry.ConnectionId).SendAsync("SessionRevoked", new
            {
                reason,
                timestamp = DateTime.UtcNow
            }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Non-fatal SessionRevoked push failure for connection {ConnectionId}.", entry.ConnectionId);
        }

        try
        {
            entry.AbortAction?.Invoke();
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Non-fatal abort callback failure for connection {ConnectionId}.", entry.ConnectionId);
        }
    }

    public Task PublishNotificationCreatedAsync(PlatformNotification notification, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationCreated", notification, null, cancellationToken);

    public Task PublishNotificationReadAsync(PlatformNotification notification, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationRead", notification, true, cancellationToken);

    public Task PublishNotificationArchivedAsync(PlatformNotification notification, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationArchived", notification, null, cancellationToken);

    public Task PublishNotificationArchivedAsync(PlatformNotification notification, bool wasUnread, CancellationToken cancellationToken = default) =>
        PublishNotificationEventAsync("NotificationArchived", notification, wasUnread, cancellationToken);

    public Task PublishNotificationsAllReadAsync(
        long? actorUserId,
        long? organizationId,
        int updatedCount,
        int unreadCount,
        CancellationToken cancellationToken = default) =>
        PublishNotificationsAllReadAsync(actorUserId, organizationId, updatedCount, unreadCount, null, null, null, false, cancellationToken);

    public async Task PublishNotificationsAllReadAsync(
        long? actorUserId,
        long? organizationId,
        int updatedCount,
        int unreadCount,
        string? scope,
        string? category,
        string? severity,
        bool userTargetedOnly,
        CancellationToken cancellationToken = default)
    {
        if (updatedCount <= 0)
        {
            return;
        }

        await PruneExpiredConnectionsAsync(cancellationToken);

        DateTime now = DateTime.UtcNow;
        string eventId = $"NotificationsAllRead:{actorUserId ?? 0}:{organizationId ?? 0}:{scope ?? "all"}:{category ?? "all"}:{severity ?? "all"}:{updatedCount}:{unreadCount}:{now.Ticks / TimeSpan.TicksPerSecond}";
        if (!TryAcquireEventSlot(eventId, now))
        {
            return;
        }

        string targetGroup = userTargetedOnly && actorUserId.HasValue
            ? GetUserGroupName(actorUserId.Value)
            : PlatformAdminsGroup;

        var payload = new
        {
            eventId,
            eventType = "NotificationsAllRead",
            actorUserId,
            organizationId,
            scope,
            category,
            severity,
            userTargetedOnly,
            updatedCount,
            unreadCount,
            timestamp = now
        };

        try
        {
            await _hubContext.Clients.Group(targetGroup).SendAsync("NotificationsAllRead", payload, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Non-fatal SignalR dispatch failure for NotificationsAllRead.");
        }
    }

    private async Task PublishNotificationEventAsync(
        string eventType,
        PlatformNotification notification,
        bool? wasUnread,
        CancellationToken cancellationToken)
    {
        if (notification == null || notification.NotificationId <= 0)
        {
            return;
        }

        await PruneExpiredConnectionsAsync(cancellationToken);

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
            wasUnread,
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
            sourceType = n.SourceType ?? "",
            sourceRecordId = n.SourceRecordId,
            actionModule = n.ActionModule ?? "",
            actionRecordId = n.ActionRecordId,
            dedupeKey = n.DedupeKey ?? "",
            createdByUserId = n.CreatedByUserId,
            readByUserId = n.ReadByUserId,
            readAt = n.ReadAt,
            archivedByUserId = n.ArchivedByUserId,
            archivedAt = n.ArchivedAt,
            createdAt = n.CreatedAt,
            updatedAt = n.UpdatedAt
        };
    }

    private bool TryAcquireEventSlot(string eventId, DateTime utcNow)
    {
        lock (_dedupeLock)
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
}
