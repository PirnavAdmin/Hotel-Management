using System.Data;
using HMS.Data;
using Microsoft.EntityFrameworkCore;

namespace HMS.Services;

public static class DailyOrderNumberAllocator
{
    public static async Task<(int Number, DateTime Date)> AllocateAsync(AppDbContext context, long scopeId)
    {
        if (scopeId <= 0)
        {
            throw new InvalidOperationException("A valid branch is required to allocate a daily order number.");
        }

        var timeZoneId = OperatingSystem.IsWindows() ? "India Standard Time" : "Asia/Kolkata";
        var localTime = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(timeZoneId));
        var businessDate = localTime.AddHours(-4).Date;

        if (context.Database.IsInMemory())
        {
            var previousNumber = await context.Orders
                .Where(order => order.DailyOrderScopeId == scopeId && order.DailyOrderDate == businessDate)
                .Select(order => order.DailyOrderNumber)
                .DefaultIfEmpty()
                .MaxAsync();
            return (previousNumber + 1, businessDate);
        }

        var connection = context.Database.GetDbConnection();
        var openedHere = connection.State != ConnectionState.Open;
        if (openedHere) await context.Database.OpenConnectionAsync();

        try
        {
            await context.Database.ExecuteSqlInterpolatedAsync($@"
                INSERT INTO daily_order_sequences (scope_id, business_date, last_number)
                VALUES ({scopeId}, {businessDate}, LAST_INSERT_ID(1))
                ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1)");

            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT LAST_INSERT_ID()";
            var allocatedNumber = Convert.ToInt32(await command.ExecuteScalarAsync());
            return (allocatedNumber, businessDate);
        }
        finally
        {
            if (openedHere) await context.Database.CloseConnectionAsync();
        }
    }
}
