using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RealmWeaver.Modules.Realms.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Completers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "completers",
                schema: "realms",
                columns: table => new
                {
                    map_component_id = table.Column<Guid>(type: "uuid", nullable: false),
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    completions = table.Column<int>(type: "integer", nullable: false),
                    first_completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_completers", x => new { x.map_component_id, x.player_id });
                });

            migrationBuilder.CreateIndex(
                name: "ix_completers_map_component_id_first_completed_at",
                schema: "realms",
                table: "completers",
                columns: new[] { "map_component_id", "first_completed_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "completers",
                schema: "realms");
        }
    }
}
