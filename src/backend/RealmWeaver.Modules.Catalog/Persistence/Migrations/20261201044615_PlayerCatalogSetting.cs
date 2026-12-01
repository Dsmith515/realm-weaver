using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RealmWeaver.Modules.Catalog.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PlayerCatalogSetting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "player_catalog",
                schema: "catalog",
                table: "settings",
                type: "character varying(12)",
                maxLength: 12,
                nullable: false,
                // Existing settings keep today's behaviour for players: they see what they've held.
                defaultValue: "Held");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "player_catalog",
                schema: "catalog",
                table: "settings");
        }
    }
}
