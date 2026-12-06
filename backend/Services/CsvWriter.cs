using System.Globalization;
using System.Text;

namespace backend.Services
{
    // Shared CSV builder for every export: RFC 4180 quoting (commas, quotes, new lines)
    // and a guard against spreadsheet formula injection.
    public sealed class CsvWriter
    {
        private readonly StringBuilder sb = new();

        public CsvWriter(params string[] headers) => Row(headers);

        public CsvWriter Row(params object?[] cells)
        {
            sb.AppendJoin(',', cells.Select(Format));
            sb.Append("\r\n");
            return this;
        }

        public override string ToString() => sb.ToString();

        // UTF-8 with BOM so Excel shows names with accents correctly
        public byte[] ToBytes() =>
            Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();

        // e.g. "seed-stock_2026-12-05.csv"
        public static string FileName(string name) =>
            $"{name}_{DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}.csv";

        // Text cells that start with = + - @ (or tab / CR) get a leading ' so a spreadsheet
        // shows them as text instead of running them as a formula. Phone numbers like
        // "+250 788 123 456" are left as they are.
        public static string Escape(string? value)
        {
            if (string.IsNullOrEmpty(value))
                return "";

            var v = value;
            var looksLikePhone = v.Length > 1 && v[0] == '+' && v[1..].All(c => char.IsDigit(c) || c == ' ');
            if (!looksLikePhone && v[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
                v = "'" + v;

            return v.IndexOfAny([',', '"', '\n', '\r']) >= 0
                ? $"\"{v.Replace("\"", "\"\"")}\""
                : v;
        }

        // Numbers and dates are written in a fixed (invariant) format; only text is escaped.
        private static string Format(object? value) => value switch
        {
            null => "",
            string s => Escape(s),
            decimal d => d.ToString("0.##", CultureInfo.InvariantCulture),
            int i => i.ToString(CultureInfo.InvariantCulture),
            long l => l.ToString(CultureInfo.InvariantCulture),
            bool b => b ? "Yes" : "No",
            DateTime dt => dt.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
            DateOnly d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            IFormattable f => Escape(f.ToString(null, CultureInfo.InvariantCulture)),
            _ => Escape(value.ToString())
        };
    }
}
