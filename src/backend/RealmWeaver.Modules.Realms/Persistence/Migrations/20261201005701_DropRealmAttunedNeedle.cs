using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RealmWeaver.Modules.Realms.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DropRealmAttunedNeedle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // The weaver's attuned needle no longer goes on the realm: each player's is copied onto their completion
            // instead (#62), since the needle that matters is what each party member brought. Dev data is disposable.
            migrationBuilder.DropColumn(
                name: "attuned_needle",
                schema: "realms",
                table: "realms");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "attuned_needle",
                schema: "realms",
                table: "realms",
                type: "jsonb",
                nullable: true);
        }
    }
}
