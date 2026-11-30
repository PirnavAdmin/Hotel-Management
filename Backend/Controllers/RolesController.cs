using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1/roles")]
[Authorize(Roles = "PlatformSuperAdmin,SuperAdmin,Admin,RestaurantOwner,RestaurantAdmin")]
[Tags("Admin", "Roles")]
public class RolesController : ControllerBase
{
    private readonly SpService _spService;
    private readonly AppDbContext _context;

    public RolesController(SpService spService, AppDbContext context)
    {
        _spService = spService;
        _context = context;
    }

    [HttpGet]
    [AllowAnonymous]
    public async Task<IActionResult> GetAllRoles()
    {
        try
        {
            var roles = await _spService.ExecuteQueryAsync("sp_GetAllRoles", MapRoleDtoFromReader);
            if (roles.Count > 0)
            {
                return Ok(new
                {
                    success = true,
                    message = "Roles retrieved successfully.",
                    data = roles
                });
            }
        }
        catch
        {
            // Fallback to EF Core
        }

        var efRoles = await _context.Roles
            .AsNoTracking()
            .Where(r => r.DeletedAt == null)
            .OrderBy(r => r.RoleId)
            .Select(r => new RoleResponseDto
            {
                RoleId = r.RoleId,
                RoleName = r.RoleName,
                Description = r.Description,
                IsActive = r.IsActive
            })
            .ToListAsync();

        return Ok(new
        {
            success = true,
            message = "Roles retrieved successfully.",
            data = efRoles
        });
    }

    [HttpGet("{roleId:long}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetRoleById(long roleId)
    {
        try
        {
            var parameters = new Dictionary<string, object?> { { "p_role_id", roleId } };
            var roles = await _spService.ExecuteQueryAsync("sp_GetRoleById", MapRoleDtoFromReader, parameters);

            if (roles.Count > 0)
            {
                return Ok(new
                {
                    success = true,
                    message = "Role retrieved successfully.",
                    data = roles[0]
                });
            }
        }
        catch
        {
            // Fallback to EF Core
        }

        var role = await _context.Roles
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.RoleId == roleId && r.DeletedAt == null);

        if (role == null)
        {
            return NotFound(new
            {
                success = false,
                message = "Role not found."
            });
        }

        return Ok(new
        {
            success = true,
            message = "Role retrieved successfully.",
            data = new RoleResponseDto
            {
                RoleId = role.RoleId,
                RoleName = role.RoleName,
                Description = role.Description,
                IsActive = role.IsActive
            }
        });
    }

    public sealed class CreateRoleRequest
    {
        public string? RoleName { get; set; }
        public string? Name { get; set; }
        public string? Description { get; set; }
        public bool IsActive { get; set; } = true;
    }

    [HttpPost]
    [AllowAnonymous]
    public async Task<IActionResult> CreateRole([FromBody] CreateRoleRequest? request)
    {
        string roleName = (request?.RoleName ?? request?.Name ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(roleName))
        {
            return BadRequest(new { success = false, message = "Role name is required." });
        }

        var existing = await _context.Roles.FirstOrDefaultAsync(r =>
            r.DeletedAt == null && r.RoleName.ToLower() == roleName.ToLower());

        if (existing != null)
        {
            return Ok(new
            {
                success = true,
                message = "Role already exists.",
                data = new RoleResponseDto
                {
                    RoleId = existing.RoleId,
                    RoleName = existing.RoleName,
                    Description = existing.Description,
                    IsActive = existing.IsActive
                }
            });
        }

        DateTime now = DateTime.UtcNow;
        var newRole = new Role
        {
            RoleName = roleName,
            Description = request?.Description ?? $"Custom role {roleName}",
            IsActive = request?.IsActive ?? true,
            CreatedAt = now,
            UpdatedAt = now
        };

        _context.Roles.Add(newRole);
        await _context.SaveChangesAsync();

        return StatusCode(201, new
        {
            success = true,
            message = "Role created successfully.",
            data = new RoleResponseDto
            {
                RoleId = newRole.RoleId,
                RoleName = newRole.RoleName,
                Description = newRole.Description,
                IsActive = newRole.IsActive
            }
        });
    }

    private static RoleResponseDto MapRoleDtoFromReader(DbDataReader reader)
    {
        var descOrd = reader.GetOrdinal("description");

        return new RoleResponseDto
        {
            RoleId = reader.GetInt64(reader.GetOrdinal("role_id")),
            RoleName = reader.GetString(reader.GetOrdinal("role_name")),
            Description = reader.IsDBNull(descOrd) ? null : reader.GetString(descOrd),
            IsActive = reader.GetBoolean(reader.GetOrdinal("is_active"))
        };
    }
}
