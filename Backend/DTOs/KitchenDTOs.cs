namespace HMS.DTOs;

public class UpdateItemStatusRequest
{
    public string Status { get; set; } = string.Empty;
}

public class KotTicketDto
{
    public long TicketId { get; set; }

    public long OrderId { get; set; }

    public string? OrderNumber { get; set; }

    public int DailyOrderNumber { get; set; }

    public string OrderType { get; set; } = "DineIn";

    public long TableId { get; set; }

    public string TableName { get; set; } = string.Empty;

    public string Section { get; set; } = string.Empty;

    public string ServerName { get; set; } = string.Empty;

    public int Guests { get; set; }

    public string? CustomerName { get; set; }

    public string? CustomerPhone { get; set; }

    public string? PaymentStatus { get; set; }

    public int KotBatch { get; set; }

    public DateTime OrderTime { get; set; }

    public DateTime? CookingStartedAt { get; set; }

    public DateTime? CompletedAt { get; set; }

    public string TicketStatus { get; set; } = "Queued";

    public List<OrderItemDto> Items { get; set; } = new();
}
