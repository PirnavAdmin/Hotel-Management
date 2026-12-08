using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace HMS.Hubs;

/// <summary>
/// Dedicated SignalR hub for real-time Super Admin platform notification delivery.
/// Restricted exclusively to authenticated PlatformSuperAdmin users.
/// </summary>
[Authorize(Roles = "PlatformSuperAdmin")]
public sealed class SuperAdminNotificationHub : Hub
{
    public const string PlatformAdminsGroup = "platform-super-admins";

    public static string UserGroup(string userId) => $"superadmin-user-{userId}";

    public override async Task OnConnectedAsync()
    {
        if (Context.User?.Identity?.IsAuthenticated != true ||
            !Context.User.IsInRole("PlatformSuperAdmin"))
        {
            Context.Abort();
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, PlatformAdminsGroup);

        var userId = Context.User.FindFirstValue("userId")
            ?? Context.User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? Context.User.FindFirstValue("sub");

        if (!string.IsNullOrWhiteSpace(userId))
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, PlatformAdminsGroup);

        var userId = Context.User?.FindFirstValue("userId")
            ?? Context.User?.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? Context.User?.FindFirstValue("sub");

        if (!string.IsNullOrWhiteSpace(userId))
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, UserGroup(userId));
        }

        await base.OnDisconnectedAsync(exception);
    }
}
