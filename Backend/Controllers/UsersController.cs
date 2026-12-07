using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Security.Claims;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1/users")]
[Route("api/[controller]")]
[Authorize(Roles = "Admin,PlatformSuperAdmin,RestaurantOwner,RestaurantAdmin,BranchManager")]
[Tags("Admin", "Users")]
public class UsersController : ControllerBase
{
    private readonly SpService _spService;
    private readonly AppDbContext _context;
    private readonly LoginManagementService _loginManagementService;
    private readonly ILogger<UsersController> _logger;
    private readonly IRealtimeSyncService _realtimeSync;

    public UsersController(
        SpService spService,
        AppDbContext context,
        LoginManagementService loginManagementService,
        ILogger<UsersController> logger,
        IRealtimeSyncService realtimeSync)
    {
        _spService = spService;
        _context = context;
        _loginManagementService = loginManagementService;
        _logger = logger;
        _realtimeSync = realtimeSync;
    }

    [HttpGet]
    [AllowAnonymous]
    public async Task<IActionResult> GetUsers()
    {
        try
        {
            _logger.LogInformation("Fetching all users via SP.");
            var users = await _spService.ExecuteQueryAsync("sp_GetUsers", MapUserDtoFromReader);

            return Ok(new
            {
                success = true,
                message = "Users retrieved successfully.",
                count = users.Count,
                data = users
            });
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Error occurred while fetching users via SP, falling back to EF Core.");
            var efUsers = await _context.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Where(u => u.DeletedAt == null)
                .OrderBy(u => u.UserId)
                .Select(u => new
                {
                    id = u.UserId,
                    userId = u.UserId,
                    username = u.UserName,
                    userName = u.UserName,
                    fullName = u.FullName,
                    name = u.FullName,
                    email = u.Email ?? "",
                    phone = u.Phone ?? "",
                    role = u.Role != null ? u.Role.RoleName : "User POS",
                    roleName = u.Role != null ? u.Role.RoleName : "User POS",
                    branchId = u.BranchId,
                    branchName = "",
                    isActive = u.IsActive,
                    status = u.IsActive ? "Active" : "Inactive",
                    createdAt = u.CreatedAt
                })
                .ToListAsync();

            return Ok(new
            {
                success = true,
                message = "Users retrieved successfully.",
                count = efUsers.Count,
                data = efUsers
            });
        }
    }

    [HttpGet("{id}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetUserById(string id)
    {
        try
        {
            var resolvedId = ResolveIdentifier(id);
            _logger.LogInformation("Fetching user by identifier {UserId} (resolved: {ResolvedId}) via SP.", id, resolvedId);
            var users = await _spService.ExecuteQueryAsync("sp_GetUserByIdentifier", MapUserDtoFromReader, new Dictionary<string, object?> { { "p_identifier", resolvedId } });

            if (users.Count == 0)
            {
                _logger.LogWarning("User {UserId} not found.", id);
                return NotFound(new { success = false, message = $"User with identifier '{id}' not found." });
            }

            return Ok(new
            {
                success = true,
                message = "User retrieved successfully.",
                data = users[0]
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while fetching user {UserId}", id);
            return StatusCode(500, new { success = false, message = "An error occurred while fetching the user." });
        }
    }

    [HttpPut("{id}/password")]
    public async Task<IActionResult> ChangePassword(string id, [FromBody] ChangePasswordRequest request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(new { success = false, message = "Invalid input data.", errors = ModelState });
        }

        try
        {
            var resolvedId = ResolveIdentifier(id);
            _logger.LogInformation("Changing password for user {UserId} (resolved: {ResolvedId}) via SP.", id, resolvedId);
            var users = await _spService.ExecuteQueryAsync("sp_GetUserByIdentifier", MapUserFromReader, new Dictionary<string, object?> { { "p_identifier", resolvedId } });

            if (users.Count == 0)
            {
                _logger.LogWarning("User {UserId} not found for password change.", id);
                return NotFound(new { success = false, message = $"User with identifier '{id}' not found." });
            }

            var user = users[0];
            var passwordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);

            var parameters = new Dictionary<string, object?>
            {
                { "p_user_id", user.UserId },
                { "p_password", request.NewPassword },
                { "p_password_hash", passwordHash }
            };

            await _spService.ExecuteNonQueryAsync("sp_UpdateUserPassword", parameters);

            string? actorRaw = User?.FindFirstValue("userId")
                ?? User?.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User?.FindFirstValue("sub");
            long? actorId = long.TryParse(actorRaw, out long parsedActor) && parsedActor > 0 ? parsedActor : null;
            await SessionSecurityService.RevokeUserSessionsAsync(
                _context,
                user.UserId,
                actorId,
                "Password changed by administrator");

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "user:passwordChanged",
                Module = "Users",
                Action = "passwordChanged",
                BranchId = 1,
                RecordId = user.UserId.ToString(),
                Data = new { userId = user.UserId, username = user.UserName }
            });

            _logger.LogInformation("Password updated successfully for user {UserId}", id);
            return Ok(new { success = true, message = "Password updated successfully." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while updating password for user {UserId}", id);
            return StatusCode(500, new { success = false, message = "An error occurred while updating the password." });
        }
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteUser(string id)
    {
        try
        {
            var resolvedId = ResolveIdentifier(id);
            _logger.LogInformation("Deleting user {UserId} (resolved: {ResolvedId}) via SP.", id, resolvedId);
            var users = await _spService.ExecuteQueryAsync("sp_GetUserByIdentifier", MapUserFromReader, new Dictionary<string, object?> { { "p_identifier", resolvedId } });

            if (users.Count == 0)
            {
                _logger.LogWarning("User {UserId} not found for deletion.", id);
                return NotFound(new { success = false, message = $"User with identifier '{id}' not found." });
            }

            var user = users[0];
            await _spService.ExecuteNonQueryAsync("sp_DeleteUser", new Dictionary<string, object?> { { "p_user_id", user.UserId } });

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "user:deleted",
                Module = "Users",
                Action = "deleted",
                BranchId = 1,
                RecordId = user.UserId.ToString(),
                Data = new { userId = user.UserId, username = user.UserName }
            });

            _logger.LogInformation("User {UserId} soft-deleted successfully.", id);
            return Ok(new { success = true, message = "User deleted successfully." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while deleting user {UserId}", id);
            return StatusCode(500, new { success = false, message = "An error occurred while deleting the user." });
        }
    }

    [HttpPost]
    public async Task<IActionResult> CreateUser([FromBody] CreateUserApiRequest request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            return BadRequest(new { success = false, message = "Username and password are required." });
        }

        var dto = new CreateLoginDto
        {
            UserName = request.Username.Trim(),
            FullName = !string.IsNullOrWhiteSpace(request.FullName) ? request.FullName.Trim() : (!string.IsNullOrWhiteSpace(request.Name) ? request.Name.Trim() : request.Username.Trim()),
            Email = request.Email?.Trim(),
            Phone = !string.IsNullOrWhiteSpace(request.Phone) ? request.Phone.Trim() : (request.PhoneNumber?.Trim() ?? string.Empty),
            Password = request.Password,
            AccountRole = !string.IsNullOrWhiteSpace(request.Role) ? request.Role.Trim() : "User POS"
        };

        var result = await _loginManagementService.CreateLoginAsync(dto);

        if (result != null)
        {
            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "user:created",
                Module = "Users",
                Action = "created",
                BranchId = 1,
                Data = result
            });
        }

        return Ok(result);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] UpdateUserApiRequest request)
    {
        try
        {
            long? numericId = null;
            if (long.TryParse(id, out long parsedId)) numericId = parsedId;
            else if (Guid.TryParse(id, out Guid guid))
            {
                byte[] bytes = guid.ToByteArray();
                numericId = BitConverter.ToInt64(bytes, 0);
            }

            var user = await _context.Users.FirstOrDefaultAsync(u =>
                (numericId.HasValue && u.UserId == numericId.Value) ||
                u.UserName == id ||
                u.Email == id);

            if (user == null)
            {
                return NotFound(new { success = false, message = $"User with identifier '{id}' not found." });
            }

            if (!string.IsNullOrWhiteSpace(request.FullName) || !string.IsNullOrWhiteSpace(request.Name))
            {
                user.FullName = request.FullName ?? request.Name;
            }
            if (!string.IsNullOrWhiteSpace(request.Email))
            {
                user.Email = request.Email.Trim();
            }
            if (!string.IsNullOrWhiteSpace(request.Phone) || !string.IsNullOrWhiteSpace(request.PhoneNumber))
            {
                user.Phone = request.Phone ?? request.PhoneNumber;
            }
            if (!string.IsNullOrWhiteSpace(request.Role))
            {
                var role = await _context.Roles.FirstOrDefaultAsync(r => r.RoleName == request.Role || r.RoleName.Contains(request.Role));
                if (role != null) user.RoleId = role.RoleId;
            }
            if (request.IsActive.HasValue)
            {
                user.IsActive = request.IsActive.Value;
            }

            user.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            var sanitizedUser = new
            {
                userId = user.UserId,
                userName = user.UserName,
                fullName = user.FullName,
                email = user.Email,
                phone = user.Phone,
                roleId = user.RoleId,
                updatedAt = user.UpdatedAt
            };

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "user:updated",
                Module = "Users",
                Action = "updated",
                BranchId = 1,
                RecordId = user.UserId.ToString(),
                Data = sanitizedUser
            });

            return Ok(new { success = true, message = "User details updated successfully.", data = sanitizedUser });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error occurred while updating user {UserId}", id);
            return StatusCode(500, new { success = false, message = "An error occurred while updating the user: " + ex.Message });
        }
    }

    private static UserDto MapUserDtoFromReader(DbDataReader reader)
    {
        long userId = reader.GetInt64(reader.GetOrdinal("user_id"));
        string username = reader.GetString(reader.GetOrdinal("user_name"));
        var fnOrd = reader.GetOrdinal("full_name");
        string fullName = reader.IsDBNull(fnOrd) ? username : reader.GetString(fnOrd);
        var phoneOrd = reader.GetOrdinal("phone");
        string phone = reader.IsDBNull(phoneOrd) ? string.Empty : reader.GetString(phoneOrd);
        var rNameOrd = reader.GetOrdinal("role_name");
        string role = reader.IsDBNull(rNameOrd) ? "User" : reader.GetString(rNameOrd);

        return new UserDto
        {
            Id = LongToGuid(userId),
            UserId = userId,
            Name = !string.IsNullOrWhiteSpace(fullName) ? fullName : username,
            Username = username,
            Email = reader.GetString(reader.GetOrdinal("email")),
            Phone = phone,
            Role = role,
            IsActive = reader.GetBoolean(reader.GetOrdinal("is_active")),
            CreatedAt = reader.GetDateTime(reader.GetOrdinal("created_at"))
        };
    }

    private static User MapUserFromReader(DbDataReader reader)
    {
        return new User
        {
            UserId = reader.GetInt64(reader.GetOrdinal("user_id")),
            RoleId = reader.GetInt64(reader.GetOrdinal("role_id")),
            UserName = reader.GetString(reader.GetOrdinal("user_name")),
            Email = reader.GetString(reader.GetOrdinal("email")),
            IsActive = reader.GetBoolean(reader.GetOrdinal("is_active"))
        };
    }

    private static string ResolveIdentifier(string id)
    {
        if (string.IsNullOrWhiteSpace(id)) return id;
        if (Guid.TryParse(id, out Guid guid))
        {
            byte[] bytes = guid.ToByteArray();
            long numericId = BitConverter.ToInt64(bytes, 0);
            if (numericId > 0)
            {
                return numericId.ToString();
            }
        }
        return id.Trim();
    }

    private static Guid LongToGuid(long value)
    {
        byte[] bytes = new byte[16];
        BitConverter.GetBytes(value).CopyTo(bytes, 0);
        return new Guid(bytes);
    }
}

public class CreateUserApiRequest
{
    public string? Username { get; set; }
    public string? Name { get; set; }
    public string? FullName { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Password { get; set; }
    public string? Role { get; set; }
    public string? RestaurantName { get; set; }
    public string? BranchName { get; set; }
    public bool IsActive { get; set; } = true;
}

public class UpdateUserApiRequest
{
    public string? Name { get; set; }
    public string? FullName { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Role { get; set; }
    public string? RestaurantName { get; set; }
    public string? BranchName { get; set; }
    public bool? IsActive { get; set; }
}
