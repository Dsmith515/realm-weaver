using System.Collections.Generic;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RealmWeaver.Modules.Realms.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RealmElementAndMobTypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "element",
                schema: "realms",
                table: "realms",
                type: "character varying(24)",
                maxLength: 24,
                nullable: false,
                defaultValue: "None");

            migrationBuilder.AddColumn<List<string>>(
                name: "mob_types",
                schema: "realms",
                table: "realms",
                type: "text[]",
                nullable: false,
                defaultValueSql: "'{}'");

            // Every stored document already says both, as "frost" and ["beast"]; the column holds the enum's name, "Frost".
            migrationBuilder.Sql(
                """
                UPDATE realms.realms
                SET element = initcap(coalesce(document -> 'request' ->> 'element', 'none')),
                    mob_types = ARRAY(SELECT jsonb_array_elements_text(coalesce(document -> 'request' -> 'mobTags', '[]')));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "element",
                schema: "realms",
                table: "realms");

            migrationBuilder.DropColumn(
                name: "mob_types",
                schema: "realms",
                table: "realms");
        }
    }
}
