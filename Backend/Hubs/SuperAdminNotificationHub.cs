using System;
using System.Security.Claims;
using System.Threading.Tasks;
using HMS.Data;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace HMS.Hubs;

/// <summary>
/// Dedicated SignalR hub for real-time Super Admin platform notification delivery.
/// Strictly restricted to active, authenticated PlatformSuperAdmin accounts.
/// </summary>
[Authorize(Roles = "PlatformSuperAdmin")]
public class SuperAdminNotificationHub : Hub
{
    private readonly ISuperAdminNotificationPublisher _publisher;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<SuperAdminNotificationHub> _logger;

    public SuperAdminNotificationHub(
        ISuperAdminNotificationPublisher publisher,
        IServiceScopeFactory scopeFactory,
        ILogger<SuperAdminNotificationHub> logger)
    {
        _publisher = publisher;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public override async Task OnConnectedAsync()
    {
        var user = Context.User;
        if (user?.Identity?.IsAuthenticated != true ||
            string.Equals(user.FindFirstValue("token_type"), "customer", StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning("Rejecting unauthenticated or customer connection to SuperAdminNotificationHub: {ConnectionId}", Context.ConnectionId);
            Context.Abort();
            return;
        }

        string? rawUserId = user.FindFirstValue("userId")
            ?? user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? user.FindFirstValue("sub");
        string? claimRole = user.FindFirstValue(ClaimTypes.Role)
            ?? user.FindFirstValue("roleName")
            ?? user.FindFirstValue("role");

        if (!long.TryParse(rawUserId, out long userId) ||
            userId <= 0 ||
            !string.Equals(claimRole, "PlatformSuperAdmin", StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning("Rejecting unauthorized role/user connection to SuperAdminNotificationHub: userId={UserId}, role={Role}", rawUserId, claimRole);
            Context.Abort();
            return;
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var dbUser = await db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);

        if (dbUser == null ||
            !dbUser.IsActive ||
            dbUser.Role == null ||
            !dbUser.Role.IsActive ||
            !string.Equals(dbUser.Role.RoleName, "PlatformSuperAdmin", StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning("Rejecting non-PlatformSuperAdmin or inactive DB account {UserId} on SuperAdminNotificationHub.", userId);
            Context.Abort();
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, SuperAdminNotificationRealtimeService.PlatformAdminsGroup);
        await Groups.AddToGroupAsync(Context.ConnectionId, SuperAdminNotificationRealtimeService.GetUserGroupName(userId));
        _publisher.TrackConnection(Context.ConnectionId, userId);

        await Clients.Caller.SendAsync("Connected", new
        {
            connectionId = Context.ConnectionId,
            authenticated = true,
            userId,
            timestamp = DateTime.UtcNow
        });

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        _publisher.UntrackConnection(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }
}
