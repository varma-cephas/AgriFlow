namespace backend.Services
{
    public static class RatingRules
    {
        /// <summary>A farm's average is shown to buyers only from this many ratings, so one review can't define a new farm.</summary>
        public const int MinRatingsToShow = 3;

        /// <summary>Days after delivery during which the buyer can rate.</summary>
        public const int RateWindowDays = 30;

        /// <summary>Days after rating during which the buyer can change it.</summary>
        public const int EditWindowDays = 7;

        public const int MaxComment = 300;

        /// <summary>Order line statuses that count as delivered, once the buyer has checked the delivery.</summary>
        public static readonly string[] DeliveredStatuses = ["Delivered", "Invoiced", "Paid"];
    }
}
