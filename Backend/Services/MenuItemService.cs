using System;
using System.Collections.Generic;
using System.Data.Common;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HMS.Services;

public class MenuItemService
{
    private readonly SpService _spService;
    private readonly AppDbContext _context;
    private readonly IWebHostEnvironment _environment;
    private readonly ILogger<MenuItemService> _logger;

    private static readonly string[] AllowedExtensions = { ".jpg", ".jpeg", ".png", ".webp" };
    private static readonly string[] AllowedContentTypes = { "image/jpeg", "image/png", "image/webp", "image/pjpeg", "image/x-png" };
    private const long MaxFileSizeBytes = 5 * 1024 * 1024; // 5 MB

    public MenuItemService(SpService spService, AppDbContext context, IWebHostEnvironment environment, ILogger<MenuItemService> logger)
    {
        _spService = spService;
        _context = context;
        _environment = environment;
        _logger = logger;
    }

    private static long EnsureValidBranchId(long branchId)
    {
        if (branchId <= 0)
        {
            throw new ArgumentException("A valid branchId (> 0) is required for menu operations.", nameof(branchId));
        }

        return branchId;
    }

    public async Task<List<MenuItemResponseDto>> GetMenuItemsAsync(long branchId, string? search = null, string? category = null, string? dietaryType = null, bool? isSpecial = null)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var parameters = new Dictionary<string, object?>
        {
            { "p_search", search },
            { "p_category", category },
            { "p_dietary_type", dietaryType },
            { "p_branch_id", scopedBranchId }
        };

        var items = await _spService.ExecuteQueryAsync("sp_GetMenuItems", MapFromReader, parameters);
        items = items.Where(x => x.BranchId == scopedBranchId).ToList();

        if (isSpecial.HasValue)
        {
            items = items.Where(x => x.IsChefsSpecial == isSpecial.Value).ToList();
        }

        return items;
    }

    public async Task<MenuItemResponseDto?> GetMenuItemByIdAsync(long id, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var parameters = new Dictionary<string, object?>
        {
            { "p_menu_item_id", id },
            { "p_branch_id", scopedBranchId }
        };
        var items = await _spService.ExecuteQueryAsync("sp_GetMenuItemById", MapFromReader, parameters);
        var item = items.Count > 0 ? items[0] : null;
        return item != null && item.BranchId == scopedBranchId ? item : null;
    }

    public async Task<MenuItemResponseDto> CreateMenuItemAsync(CreateMenuItemDto dto, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var trimmedName = dto.DishName.Trim();
        var trimmedCat = dto.Category.Trim();
        bool isDrink = DrinkCategoryHelper.IsDrinkCategory(trimmedCat, dto.DrinkType, dto.IsBarItem ?? false);

        string? finalDrinkType = dto.DrinkType;
        if (isDrink && string.IsNullOrWhiteSpace(finalDrinkType))
        {
            finalDrinkType = DrinkCategoryHelper.IsAlcoholicCategory(trimmedCat, null, dto.AlcoholPct) ? "Alcoholic" : "Non-Alcoholic";
        }

        decimal? finalAbv = dto.AlcoholPct;
        if (isDrink && !finalAbv.HasValue)
        {
            if (finalDrinkType == "Alcoholic")
            {
                var lowerCat = trimmedCat.ToLowerInvariant();
                if (lowerCat.Contains("beer")) finalAbv = 5.0m;
                else if (lowerCat.Contains("wine")) finalAbv = 12.0m;
                else finalAbv = 40.0m;
            }
            else
            {
                finalAbv = 0.0m;
            }
        }

        string? finalMeasure = dto.ServingMeasure;
        if (isDrink && string.IsNullOrWhiteSpace(finalMeasure))
        {
            var lowerCat = trimmedCat.ToLowerInvariant();
            if (lowerCat.Contains("beer")) finalMeasure = "330 ml (Pint)";
            else if (lowerCat.Contains("wine")) finalMeasure = "Glass (150 ml)";
            else if (lowerCat.Contains("tea") || lowerCat.Contains("coffee")) finalMeasure = "Cup (150 ml)";
            else if (finalDrinkType == "Alcoholic") finalMeasure = "30 ml (Single Peg)";
            else finalMeasure = "Glass (250 ml)";
        }

        var finalDietaryType = DrinkCategoryHelper.NormalizeDietaryType(dto.DietaryType, trimmedCat, finalDrinkType, isDrink, dto.IsVeg, finalAbv);
        var finalImageUrl = ProcessImageUrl(dto.ImageUrl);

        _logger.LogInformation("Creating menu item: {DishName}, Category: {Category}, DietaryType: {DietaryType}, IsDrink: {IsDrink}, BranchId: {BranchId}", trimmedName, trimmedCat, finalDietaryType, isDrink, scopedBranchId);

        // Requirement 6: Prevent duplicate records within the same branch (case-insensitive)
        var existing = await _context.MenuItems.FirstOrDefaultAsync(m =>
            m.DeletedAt == null &&
            m.BranchId == scopedBranchId &&
            m.DishName.ToLower() == trimmedName.ToLower());
        if (existing != null)
        {
            _logger.LogInformation("Item '{DishName}' already exists in branch {BranchId} (ID: {Id}). Synchronizing existing record to prevent duplicate.", trimmedName, scopedBranchId, existing.MenuItemId);
            existing.DishName = trimmedName;
            existing.Category = trimmedCat;
            existing.Price = dto.Price;
            existing.DietaryType = finalDietaryType;
            existing.SpiceLevel = dto.SpiceLevel;
            existing.PrepTimeMinutes = dto.PrepTimeMinutes ?? 15;
            existing.ShortDescription = dto.ShortDescription?.Trim();
            if (!string.IsNullOrWhiteSpace(finalImageUrl))
            {
                existing.ImageUrl = finalImageUrl;
            }
            existing.IsChefsSpecial = dto.IsChefsSpecial;
            existing.IsAvailable = dto.IsAvailable;
            existing.IsBarItem = isDrink;
            existing.DrinkType = isDrink ? finalDrinkType : null;
            existing.AlcoholPct = isDrink ? finalAbv : null;
            existing.ServingMeasure = isDrink ? finalMeasure : null;
            if (dto.Recipe.HasValue)
            {
                existing.RecipeJson = dto.Recipe.Value.GetRawText();
            }
            existing.UpdatedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return (await GetMenuItemByIdAsync(existing.MenuItemId, scopedBranchId))!;
        }

        var entity = new MenuItem
        {
            DishName = trimmedName,
            Category = trimmedCat,
            Price = dto.Price,
            DietaryType = finalDietaryType,
            SpiceLevel = dto.SpiceLevel,
            PrepTimeMinutes = dto.PrepTimeMinutes ?? 15,
            ShortDescription = dto.ShortDescription?.Trim(),
            ImageUrl = finalImageUrl,
            IsChefsSpecial = dto.IsChefsSpecial,
            IsAvailable = dto.IsAvailable,
            IsBarItem = isDrink,
            DrinkType = isDrink ? finalDrinkType : null,
            AlcoholPct = isDrink ? finalAbv : null,
            ServingMeasure = isDrink ? finalMeasure : null,
            BranchId = scopedBranchId,
            RecipeJson = dto.Recipe?.GetRawText(),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.MenuItems.Add(entity);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Menu item created with ID: {Id}, BranchId: {BranchId}, DietaryType: {DietaryType}, IsBarItem: {IsBarItem}", entity.MenuItemId, scopedBranchId, finalDietaryType, isDrink);
        return (await GetMenuItemByIdAsync(entity.MenuItemId, scopedBranchId))!;
    }

    public async Task<MenuItemResponseDto?> UpdateMenuItemAsync(long id, UpdateMenuItemDto dto, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        _logger.LogInformation("Updating menu item ID: {Id}, BranchId: {BranchId}, DishName: {DishName}", id, scopedBranchId, dto.DishName);

        var existing = await _context.MenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && m.BranchId == scopedBranchId && m.DeletedAt == null);
        if (existing == null)
        {
            _logger.LogWarning("Update failed: Menu item ID {Id} not found in branch {BranchId}.", id, scopedBranchId);
            return null;
        }

        var trimmedName = dto.DishName.Trim();
        var trimmedCat = dto.Category.Trim();
        bool isDrink = DrinkCategoryHelper.IsDrinkCategory(trimmedCat, dto.DrinkType, dto.IsBarItem ?? false);

        string? finalDrinkType = dto.DrinkType;
        if (isDrink && string.IsNullOrWhiteSpace(finalDrinkType))
        {
            finalDrinkType = DrinkCategoryHelper.IsAlcoholicCategory(trimmedCat, existing.DrinkType, dto.AlcoholPct ?? existing.AlcoholPct) ? "Alcoholic" : "Non-Alcoholic";
        }

        decimal? finalAbv = dto.AlcoholPct ?? (isDrink ? existing.AlcoholPct : null);
        if (isDrink && !finalAbv.HasValue)
        {
            if (finalDrinkType == "Alcoholic")
            {
                var lowerCat = trimmedCat.ToLowerInvariant();
                if (lowerCat.Contains("beer")) finalAbv = 5.0m;
                else if (lowerCat.Contains("wine")) finalAbv = 12.0m;
                else finalAbv = 40.0m;
            }
            else
            {
                finalAbv = 0.0m;
            }
        }

        string? finalMeasure = !string.IsNullOrWhiteSpace(dto.ServingMeasure) ? dto.ServingMeasure.Trim() : (isDrink ? existing.ServingMeasure : null);
        var finalDietaryType = DrinkCategoryHelper.NormalizeDietaryType(dto.DietaryType, trimmedCat, finalDrinkType, isDrink, dto.IsVeg, finalAbv);

        var finalImageUrl = !string.IsNullOrWhiteSpace(dto.ImageUrl)
            ? ProcessImageUrl(dto.ImageUrl)
            : existing.ImageUrl;

        existing.DishName = trimmedName;
        existing.Category = trimmedCat;
        existing.Price = dto.Price;
        existing.DietaryType = finalDietaryType;
        existing.SpiceLevel = dto.SpiceLevel;
        existing.PrepTimeMinutes = dto.PrepTimeMinutes ?? 15;
        existing.ShortDescription = dto.ShortDescription?.Trim();
        existing.ImageUrl = finalImageUrl;
        existing.IsChefsSpecial = dto.IsChefsSpecial;
        existing.IsAvailable = dto.IsAvailable;
        existing.IsBarItem = isDrink;
        existing.DrinkType = isDrink ? finalDrinkType : null;
        existing.AlcoholPct = isDrink ? finalAbv : null;
        existing.ServingMeasure = isDrink ? finalMeasure : null;
        if (dto.Recipe.HasValue)
        {
            existing.RecipeJson = dto.Recipe.Value.GetRawText();
        }
        existing.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        _logger.LogInformation("Menu item ID {Id} updated successfully in branch {BranchId}. DietaryType: {DietaryType}, IsBarItem: {IsBarItem}", id, scopedBranchId, finalDietaryType, isDrink);

        return await GetMenuItemByIdAsync(id, scopedBranchId);
    }

    public async Task<bool> DeleteMenuItemAsync(long id, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var existing = await GetMenuItemByIdAsync(id, scopedBranchId);
        if (existing == null) return false;

        var parameters = new Dictionary<string, object?>
        {
            { "p_menu_item_id", id },
            { "p_branch_id", scopedBranchId }
        };
        await _spService.ExecuteNonQueryAsync("sp_DeleteMenuItem", parameters);
        _logger.LogInformation("Menu item ID {Id} marked as deleted in branch {BranchId}.", id, scopedBranchId);
        return true;
    }

    public async Task<List<string>> GetCategoriesAsync(long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var parameters = new Dictionary<string, object?> { { "p_branch_id", scopedBranchId } };
        return await _spService.ExecuteQueryAsync("sp_GetMenuCategories", reader => reader.GetString(0), parameters);
    }

    public async Task<MenuCategory> CreateCategoryAsync(CreateCategoryRequest request, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var category = new MenuCategory
        {
            Id = Guid.NewGuid(),
            Name = request.Name.Trim(),
            DisplayOrder = request.DisplayOrder,
            BranchId = scopedBranchId
        };

        var parameters = new Dictionary<string, object?>
        {
            { "p_id", category.Id.ToString() },
            { "p_name", category.Name },
            { "p_display_order", category.DisplayOrder },
            { "p_branch_id", scopedBranchId }
        };

        await _spService.ExecuteNonQueryAsync("sp_CreateMenuCategory", parameters);
        _logger.LogInformation("Menu category created: {CategoryName} in branch {BranchId}", category.Name, scopedBranchId);
        return category;
    }

    public async Task<bool> DeleteCategoryAsync(string name, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var parameters = new Dictionary<string, object?>
        {
            { "p_name", name.Trim() },
            { "p_branch_id", scopedBranchId }
        };
        await _spService.ExecuteNonQueryAsync("sp_DeleteMenuCategory", parameters);
        _logger.LogInformation("Menu category deleted: {CategoryName} in branch {BranchId}", name, scopedBranchId);
        return true;
    }

    public async Task<MenuItemResponseDto?> ToggleAvailabilityAsync(long id, bool isAvailable, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        var entity = await _context.MenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && m.BranchId == scopedBranchId && m.DeletedAt == null);
        if (entity == null)
        {
            return null;
        }

        entity.IsAvailable = isAvailable;
        entity.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        _logger.LogInformation("Menu item ID {Id} availability updated to {IsAvailable} in branch {BranchId}.", id, isAvailable, scopedBranchId);
        return await GetMenuItemByIdAsync(id, scopedBranchId);
    }

    public async Task<MenuItemResponseDto?> ToggleAvailabilityAnyAsync(string identifier, bool isAvailable, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        if (string.IsNullOrWhiteSpace(identifier)) return null;

        var clean = identifier.Trim();
        if (clean.StartsWith("m-", StringComparison.OrdinalIgnoreCase))
        {
            clean = clean.Substring(2);
        }

        if (long.TryParse(clean, out long numId) && numId > 0)
        {
            var res = await ToggleAvailabilityAsync(numId, isAvailable, scopedBranchId);
            if (res != null) return res;
        }

        // Try lookup by DishName strictly within caller's branch
        var byName = await _context.MenuItems.FirstOrDefaultAsync(m =>
            m.DeletedAt == null &&
            m.BranchId == scopedBranchId &&
            (m.DishName.ToLower() == identifier.ToLower() || m.DishName.ToLower() == clean.ToLower()));
        if (byName != null)
        {
            byName.IsAvailable = isAvailable;
            byName.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return await GetMenuItemByIdAsync(byName.MenuItemId, scopedBranchId);
        }

        return null;
    }

    public async Task<List<MenuItemResponseDto>> GetSpecialMenuItemsAsync(long branchId, string? category = null)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        _logger.LogInformation("Fetching special menu items. Category: {Category}, BranchId: {BranchId}", category, scopedBranchId);
        var parameters = new Dictionary<string, object?>
        {
            { "p_category", category },
            { "p_branch_id", scopedBranchId }
        };

        try
        {
            var specials = await _spService.ExecuteQueryAsync("sp_GetSpecialMenuItems", MapFromReader, parameters);
            return specials.Where(i => i.BranchId == scopedBranchId).ToList();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "sp_GetSpecialMenuItems execution failed, falling back to scoped GetMenuItemsAsync for branch {BranchId}.", scopedBranchId);
            var allItems = await GetMenuItemsAsync(scopedBranchId, category: category);
            return allItems.Where(i => i.IsChefsSpecial && i.IsAvailable).ToList();
        }
    }

    public async Task<MenuItemResponseDto?> ToggleSpecialStatusAsync(long id, bool isSpecial, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        _logger.LogInformation("Updating special status for menu item ID {Id} to {IsSpecial} in branch {BranchId}", id, isSpecial, scopedBranchId);
        var entity = await _context.MenuItems.FirstOrDefaultAsync(m => m.MenuItemId == id && m.BranchId == scopedBranchId && m.DeletedAt == null);
        if (entity == null)
        {
            return null;
        }

        entity.IsChefsSpecial = isSpecial;
        entity.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        _logger.LogInformation("Menu item ID {Id} special status updated to {IsSpecial} in branch {BranchId}.", id, isSpecial, scopedBranchId);
        return await GetMenuItemByIdAsync(id, scopedBranchId);
    }

    public async Task<MenuItemResponseDto?> ToggleSpecialStatusAnyAsync(string identifier, bool isSpecial, long branchId)
    {
        var scopedBranchId = EnsureValidBranchId(branchId);
        if (string.IsNullOrWhiteSpace(identifier)) return null;

        var clean = identifier.Trim();
        if (clean.StartsWith("m-", StringComparison.OrdinalIgnoreCase))
        {
            clean = clean.Substring(2);
        }

        if (long.TryParse(clean, out long numId) && numId > 0)
        {
            var res = await ToggleSpecialStatusAsync(numId, isSpecial, scopedBranchId);
            if (res != null) return res;
        }

        var byName = await _context.MenuItems.FirstOrDefaultAsync(m =>
            m.DeletedAt == null &&
            m.BranchId == scopedBranchId &&
            (m.DishName.ToLower() == identifier.ToLower() || m.DishName.ToLower() == clean.ToLower()));
        if (byName != null)
        {
            byName.IsChefsSpecial = isSpecial;
            byName.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return await GetMenuItemByIdAsync(byName.MenuItemId, scopedBranchId);
        }

        return null;
    }

    /// <summary>
    /// Validates and saves an uploaded image file to wwwroot/uploads and returns the relative URL.
    /// </summary>
    public async Task<ImageUploadResponseDto> SaveUploadedImageAsync(IFormFile file)
    {
        if (file == null || file.Length == 0)
        {
            throw new ArgumentException("No file was provided for upload.");
        }

        if (file.Length > MaxFileSizeBytes)
        {
            throw new ArgumentException($"File size ({file.Length / (1024 * 1024):F2} MB) exceeds maximum allowed size of 5 MB.");
        }

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (string.IsNullOrEmpty(ext) || !AllowedExtensions.Contains(ext))
        {
            throw new ArgumentException($"Unsupported image extension '{ext}'. Allowed extensions are: JPG, JPEG, PNG, and WebP.");
        }

        var contentType = file.ContentType?.ToLowerInvariant() ?? string.Empty;
        if (!AllowedContentTypes.Contains(contentType))
        {
            throw new ArgumentException($"Invalid Content-Type '{contentType}'. Allowed types are JPG, JPEG, PNG, and WebP.");
        }

        // Validate image magic numbers to prevent malicious uploads
        await ValidateImageSignatureAsync(file, ext);

        var uploadsFolder = GetUploadsFolderPath();
        var uniqueFileName = $"menu_{Guid.NewGuid():N}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}{ext}";
        var filePath = Path.Combine(uploadsFolder, uniqueFileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var relativeUrl = $"/uploads/{uniqueFileName}";
        _logger.LogInformation("Successfully saved uploaded image to {Path}. Relative URL: {Url}", filePath, relativeUrl);

        return new ImageUploadResponseDto
        {
            Success = true,
            Message = "Image uploaded successfully.",
            ImageUrl = relativeUrl,
            FileName = uniqueFileName,
            FileSizeBytes = file.Length
        };
    }

    /// <summary>
    /// Processes ImageUrl. If Base64 string is received, decodes and saves it to disk so DB stays clean.
    /// </summary>
    public string? ProcessImageUrl(string? imageUrl)
    {
        if (string.IsNullOrWhiteSpace(imageUrl))
        {
            return null;
        }

        var trimmed = imageUrl.Trim();

        // Check if string is a Base64 data URL
        if (trimmed.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                var commaIdx = trimmed.IndexOf(',');
                if (commaIdx > 0)
                {
                    var header = trimmed.Substring(0, commaIdx);
                    var base64Data = trimmed.Substring(commaIdx + 1).Trim();

                    var ext = "png";
                    if (header.IndexOf("jpeg", StringComparison.OrdinalIgnoreCase) >= 0 || header.IndexOf("jpg", StringComparison.OrdinalIgnoreCase) >= 0)
                        ext = "jpg";
                    else if (header.IndexOf("webp", StringComparison.OrdinalIgnoreCase) >= 0)
                        ext = "webp";
                    else if (header.IndexOf("gif", StringComparison.OrdinalIgnoreCase) >= 0)
                        ext = "gif";

                    var bytes = Convert.FromBase64String(base64Data);
                    if (bytes.Length <= MaxFileSizeBytes)
                    {
                        var uploadsFolder = GetUploadsFolderPath();
                        var uniqueFileName = $"menu_base64_{Guid.NewGuid():N}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}.{ext}";
                        var filePath = Path.Combine(uploadsFolder, uniqueFileName);

                        File.WriteAllBytes(filePath, bytes);
                        var savedUrl = $"/uploads/{uniqueFileName}";
                        _logger.LogInformation("Converted Base64 payload into disk image file {Path}. Saved URL: {Url}", filePath, savedUrl);
                        return savedUrl;
                    }
                    else
                    {
                        _logger.LogWarning("Base64 image size exceeds maximum permitted 5MB.");
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to decode and save incoming Base64 image data.");
            }

            return null; // Don't pass massive base64 string to database
        }

        if (trimmed.Length > 500)
        {
            return trimmed.Substring(0, 500);
        }

        return trimmed;
    }

    private string GetUploadsFolderPath()
    {
        var root = _environment.WebRootPath;
        if (string.IsNullOrWhiteSpace(root))
        {
            root = Path.Combine(_environment.ContentRootPath, "wwwroot");
        }
        var uploads = Path.Combine(root, "uploads");
        if (!Directory.Exists(uploads))
        {
            Directory.CreateDirectory(uploads);
        }
        return uploads;
    }

    private static async Task ValidateImageSignatureAsync(IFormFile file, string ext)
    {
        using var stream = file.OpenReadStream();
        var header = new byte[12];
        int bytesRead = await stream.ReadAsync(header, 0, header.Length);
        if (bytesRead < 4)
        {
            throw new ArgumentException("The uploaded file header is invalid or corrupt.");
        }

        // JPEG: FF D8 FF
        if (ext is ".jpg" or ".jpeg")
        {
            if (header[0] != 0xFF || header[1] != 0xD8 || header[2] != 0xFF)
            {
                throw new ArgumentException("The file is not a valid JPEG image.");
            }
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        else if (ext == ".png")
        {
            if (header[0] != 0x89 || header[1] != 0x50 || header[2] != 0x4E || header[3] != 0x47)
            {
                throw new ArgumentException("The file is not a valid PNG image.");
            }
        }
        // WebP: RIFF ... WEBP
        else if (ext == ".webp")
        {
            if (bytesRead < 12 ||
                header[0] != 0x52 || header[1] != 0x49 || header[2] != 0x46 || header[3] != 0x46 || // RIFF
                header[8] != 0x57 || header[9] != 0x45 || header[10] != 0x42 || header[11] != 0x50)   // WEBP
            {
                throw new ArgumentException("The file is not a valid WebP image.");
            }
        }
    }

    private static MenuItemResponseDto MapFromReader(DbDataReader reader)
    {
        var category = reader.GetString(reader.GetOrdinal("category"));
        var rawDietary = reader.IsDBNull(reader.GetOrdinal("dietary_type"))
            ? null
            : reader.GetString(reader.GetOrdinal("dietary_type"));

        string? drinkType = null;
        int drinkTypeOrd = -1;
        try { drinkTypeOrd = reader.GetOrdinal("drink_type"); } catch { }
        if (drinkTypeOrd >= 0 && !reader.IsDBNull(drinkTypeOrd))
        {
            drinkType = reader.GetString(drinkTypeOrd);
        }

        decimal? alcoholPct = null;
        int alcOrd = -1;
        try { alcOrd = reader.GetOrdinal("alcohol_pct"); } catch { }
        if (alcOrd >= 0 && !reader.IsDBNull(alcOrd))
        {
            alcoholPct = reader.GetDecimal(alcOrd);
        }

        string? servingMeasure = null;
        int measureOrd = -1;
        try { measureOrd = reader.GetOrdinal("serving_measure"); } catch { }
        if (measureOrd >= 0 && !reader.IsDBNull(measureOrd))
        {
            servingMeasure = reader.GetString(measureOrd);
        }

        JsonElement? recipe = null;
        int recipeOrd = -1;
        try { recipeOrd = reader.GetOrdinal("recipe_json"); } catch { }
        if (recipeOrd >= 0 && !reader.IsDBNull(recipeOrd))
        {
            try
            {
                using var recipeDocument = JsonDocument.Parse(reader.GetString(recipeOrd));
                recipe = recipeDocument.RootElement.Clone();
            }
            catch (JsonException)
            {
                recipe = null;
            }
        }

        bool isBarItem = false;
        int barOrd = -1;
        try { barOrd = reader.GetOrdinal("is_bar_item"); } catch { }
        if (barOrd >= 0 && !reader.IsDBNull(barOrd))
        {
            isBarItem = reader.GetBoolean(barOrd);
        }

        long? branchId = null;
        int branchOrd = -1;
        try { branchOrd = reader.GetOrdinal("branch_id"); } catch { }
        if (branchOrd >= 0 && !reader.IsDBNull(branchOrd))
        {
            branchId = Convert.ToInt64(reader[branchOrd]);
        }

        var finalDietary = DrinkCategoryHelper.NormalizeDietaryType(rawDietary, category, drinkType, isBarItem, null, alcoholPct);
        bool? isVeg = finalDietary.Equals("veg", StringComparison.OrdinalIgnoreCase);

        return new MenuItemResponseDto
        {
            MenuItemId = reader.GetInt64(reader.GetOrdinal("menu_item_id")),
            BranchId = branchId,
            DishName = reader.GetString(reader.GetOrdinal("dish_name")),
            Category = category,
            Price = reader.GetDecimal(reader.GetOrdinal("price")),
            DietaryType = finalDietary,
            IsVeg = isVeg,
            SpiceLevel = reader.GetInt32(reader.GetOrdinal("spice_level")),
            PrepTimeMinutes = reader.IsDBNull(reader.GetOrdinal("prep_time_minutes")) ? 15 : reader.GetInt32(reader.GetOrdinal("prep_time_minutes")),
            ShortDescription = reader.IsDBNull(reader.GetOrdinal("short_description")) ? null : reader.GetString(reader.GetOrdinal("short_description")),
            ImageUrl = reader.IsDBNull(reader.GetOrdinal("image_url")) ? null : reader.GetString(reader.GetOrdinal("image_url")),
            IsChefsSpecial = reader.GetBoolean(reader.GetOrdinal("is_chefs_special")),
            IsAvailable = reader.GetBoolean(reader.GetOrdinal("is_available")),
            ServingMeasure = servingMeasure,
            Recipe = recipe,
            DrinkType = drinkType,
            AlcoholPct = alcoholPct,
            IsBarItem = isBarItem,
            CreatedAt = reader.GetDateTime(reader.GetOrdinal("created_at")),
            UpdatedAt = reader.GetDateTime(reader.GetOrdinal("updated_at"))
        };
    }
}
