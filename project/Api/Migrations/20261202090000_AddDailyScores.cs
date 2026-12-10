using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Academy.Api.Migrations
{
    /// <inheritdoc />
    /// <summary>Daily challenge leaderboard. Additive: the Sessions table is untouched.</summary>
    public partial class AddDailyScores : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Scores",
                columns: table => new
                {
                    SessionId = table.Column<string>(type: "TEXT", nullable: false),
                    BoardId = table.Column<string>(type: "TEXT", nullable: false),
                    Name = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    MovesUsed = table.Column<int>(type: "INTEGER", nullable: false),
                    Score = table.Column<int>(type: "INTEGER", nullable: false),
                    SubmittedAtMs = table.Column<long>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Scores", x => x.SessionId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Scores_BoardId_MovesUsed_SubmittedAtMs",
                table: "Scores",
                columns: new[] { "BoardId", "MovesUsed", "SubmittedAtMs" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Scores");
        }
    }
}
