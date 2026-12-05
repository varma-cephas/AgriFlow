using System.Text;
using backend.Services;

namespace tests.Unit
{
    public class CsvWriterTests
    {
        [Theory]
        [InlineData("plain", "plain")]
        [InlineData("", "")]
        [InlineData(null, "")]
        [InlineData("Kimironko, Kigali", "\"Kimironko, Kigali\"")]
        [InlineData("say \"hi\"", "\"say \"\"hi\"\"\"")]
        [InlineData("line1\nline2", "\"line1\nline2\"")]
        [InlineData("a\r\nb", "\"a\r\nb\"")]
        public void Escape_QuotesCommasQuotesAndNewLines(string? input, string expected) =>
            Assert.Equal(expected, CsvWriter.Escape(input));

        [Theory]
        [InlineData("=SUM(A1:A9)", "'=SUM(A1:A9)")]
        [InlineData("+cmd", "'+cmd")]
        [InlineData("-2+3", "'-2+3")]
        [InlineData("@HYPERLINK(\"x\")", "\"'@HYPERLINK(\"\"x\"\")\"")]
        [InlineData("\tTab", "'\tTab")]
        [InlineData("=1,2", "\"'=1,2\"")]
        public void Escape_GuardsAgainstFormulas(string input, string expected) =>
            Assert.Equal(expected, CsvWriter.Escape(input));

        [Theory]
        [InlineData("+250 788 123 456")]
        [InlineData("+250788123456")]
        public void Escape_LeavesPhoneNumbersAlone(string phone) =>
            Assert.Equal(phone, CsvWriter.Escape(phone));

        [Fact]
        public void Rows_FormatNumbersAndDatesInvariantly_AndOnlyEscapeText()
        {
            var csv = new CsvWriter("Name", "Qty", "When", "Day", "Paid", "Empty")
                .Row("=evil", -12.5m, new DateTime(2026, 12, 5, 8, 30, 0), new DateOnly(2026, 12, 5), true, null)
                .ToString();

            Assert.Equal("Name,Qty,When,Day,Paid,Empty\r\n'=evil,-12.5,2026-12-05 08:30,2026-12-05,Yes,\r\n", csv);
        }

        [Fact]
        public void ToBytes_StartsWithUtf8Bom()
        {
            var bytes = new CsvWriter("Farm").Row("Mukamana’s farm").ToBytes();

            Assert.Equal(Encoding.UTF8.GetPreamble(), bytes[..3]);
            Assert.Equal("Farm\r\nMukamana’s farm\r\n", Encoding.UTF8.GetString(bytes[3..]));
        }

        [Fact]
        public void FileName_IsNameUnderscoreUtcDate() =>
            Assert.Equal($"seed-stock_{DateTime.UtcNow:yyyy-MM-dd}.csv", CsvWriter.FileName("seed-stock"));
    }
}
