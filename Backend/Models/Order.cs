namespace HMS.Models;

using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

public class Order
{
    // restaurant_orders.order_id
    public long Id { get; set; }

    // restaurant_orders.order_number
    [Required]
    [MaxLength(30)]
    public string OrderNumber { get; set; } = string.Empty;

    public int DailyOrderNumber { get; set; }

    public DateTime DailyOrderDate { get; set; }

    public long DailyOrderScopeId { get; set; }

    // restaurant_orders.outlet_id
    public long OutletId { get; set; }

    // restaurant_orders.order_type
    [Required]
    [MaxLength(30)]
    public string OrderType { get; set; } = "DineIn";

    // restaurant_orders.dining_table_id
    public long? TableId { get; set; }

    // restaurant_orders.booking_id
    public long? BookingId { get; set; }

    // restaurant_orders.waiter_id
    public long? WaiterId { get; set; }

    // restaurant_orders.guests_count
    public int Guests { get; set; } = 1;

    // restaurant_orders.order_status
    public string Status { get; set; } = "Active";

    // restaurant_orders.special_instructions
    public string? SpecialInstructions { get; set; }

    // restaurant_orders.is_active
    public bool IsActive { get; set; } = true;

    // restaurant_orders.is_deleted
    public bool IsDeleted { get; set; } = false;

    // restaurant_orders.created_at
    public DateTime CreatedAt { get; set; }

    // restaurant_orders.updated_at
    public DateTime? UpdatedAt { get; set; }

    // restaurant_orders.created_by
    public long? CreatedBy { get; set; }

    // restaurant_orders.updated_by
    public long? UpdatedBy { get; set; }

    // restaurant_orders.branch_id
    public long? BranchId { get; set; }

    // restaurant_orders.customer_id
    public long? CustomerId { get; set; }

    // restaurant_orders.customer_name
    [MaxLength(120)]
    public string? CustomerName { get; set; }

    // restaurant_orders.customer_phone
    [MaxLength(20)]
    public string? CustomerPhone { get; set; }

    // restaurant_orders.customer_email
    [MaxLength(120)]
    public string? CustomerEmail { get; set; }

    // restaurant_orders.packaging_charge
    public decimal PackagingCharge { get; set; }

    // restaurant_orders.fulfillment_status ("New", "Preparing", "Ready", "PickedUp", "Completed", "Cancelled")
    [MaxLength(30)]
    public string? FulfillmentStatus { get; set; }

    // restaurant_orders.payment_status ("Paid", "Pending", "Failed")
    [MaxLength(20)]
    public string? PaymentStatus { get; set; }

    // restaurant_orders.payment_method
    [MaxLength(30)]
    public string? PaymentMethod { get; set; }

    // restaurant_orders.idempotency_key
    [MaxLength(100)]
    public string? IdempotencyKey { get; set; }

    // restaurant_orders.service_charge
    public decimal ServiceCharge { get; set; }

    // restaurant_orders.cancellation_reason
    [MaxLength(255)]
    public string? CancellationReason { get; set; }

    // restaurant_orders.cancelled_at
    public DateTime? CancelledAt { get; set; }

    // restaurant_orders.cancelled_by
    public long? CancelledBy { get; set; }

    // restaurant_orders.cancelled_by_name
    [MaxLength(120)]
    public string? CancelledByName { get; set; }

    // Navigation property
    public ICollection<OrderItem> Items { get; set; }
        = new List<OrderItem>();


    // =========================================================
    // UI / CALCULATED PROPERTIES
    // These are NOT stored in restaurant_orders.
    // =========================================================

    [NotMapped]
    public string TableName { get; set; } = string.Empty;

    [NotMapped]
    public string Section { get; set; } = string.Empty;

    [NotMapped]
    public string ServerName { get; set; } = string.Empty;

    [NotMapped]
    public decimal Subtotal { get; set; }

    [NotMapped]
    public decimal DiscountPercent { get; set; }

    [NotMapped]
    public decimal DiscountAmount { get; set; }

    [NotMapped]
    public decimal TaxPercent { get; set; } = 5m;

    [NotMapped]
    public decimal TaxAmount { get; set; }

    [NotMapped]
    public decimal ServiceChargePercent { get; set; } = 5m;

    [NotMapped]
    public decimal ServiceChargeAmount { get; set; }

    [NotMapped]
    public decimal TipAmount { get; set; }

    [NotMapped]
    public decimal GrandTotal { get; set; }

    [NotMapped]
    public string? InvoiceNo { get; set; }

    [NotMapped]
    public DateTime? SettledAt { get; set; }
    [NotMapped]
    public string? KitchenKotNumber { get; set; }
    [NotMapped]
    public string? BarBotNumber { get; set; }
}
