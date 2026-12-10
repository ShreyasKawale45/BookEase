using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BookEase.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PackagesReviewsBilling : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Payments_Bookings_BookingId",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Reviews_BusinessId",
                table: "Reviews");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientPackages_Sessions",
                table: "ClientPackages");

            migrationBuilder.AddColumn<bool>(
                name: "IsPublished",
                table: "Reviews",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "BookingId",
                table: "Payments",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<Guid>(
                name: "ClientPackageId",
                table: "Payments",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Active",
                table: "Packages",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ServiceId",
                table: "Packages",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "PricePaid",
                table: "ClientPackages",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<int>(
                name: "SessionsTotal",
                table: "ClientPackages",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<Guid>(
                name: "ClientPackageId",
                table: "Bookings",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Subscriptions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false, defaultValueSql: "NEWSEQUENTIALID()"),
                    Provider = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ProviderSubscriptionId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Interval = table.Column<byte>(type: "tinyint", nullable: false),
                    Status = table.Column<byte>(type: "tinyint", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    Currency = table.Column<string>(type: "char(3)", nullable: false),
                    CurrentPeriodEnd = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    CancelAtPeriodEnd = table.Column<bool>(type: "bit", nullable: false),
                    CancelledAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    BusinessId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Subscriptions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Subscriptions_Businesses_BusinessId",
                        column: x => x.BusinessId,
                        principalTable: "Businesses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Reviews_BusinessId_IsPublished_CreatedAt",
                table: "Reviews",
                columns: new[] { "BusinessId", "IsPublished", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Payments_ClientPackageId",
                table: "Payments",
                column: "ClientPackageId",
                filter: "[ClientPackageId] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Payments_Target",
                table: "Payments",
                sql: "[BookingId] IS NOT NULL OR [ClientPackageId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Packages_ServiceId",
                table: "Packages",
                column: "ServiceId");

            // Existing client packages: what's left is the best guess for what was bought.
            migrationBuilder.Sql("UPDATE [ClientPackages] SET [SessionsTotal] = [SessionsLeft] WHERE [SessionsTotal] < [SessionsLeft];");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientPackages_Sessions",
                table: "ClientPackages",
                sql: "[SessionsLeft] >= 0 AND [SessionsLeft] <= [SessionsTotal]");

            migrationBuilder.CreateIndex(
                name: "IX_Bookings_ClientPackageId",
                table: "Bookings",
                column: "ClientPackageId",
                filter: "[ClientPackageId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Subscriptions_BusinessId_CreatedAt",
                table: "Subscriptions",
                columns: new[] { "BusinessId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Subscriptions_ProviderSubscriptionId",
                table: "Subscriptions",
                column: "ProviderSubscriptionId",
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_Bookings_ClientPackages_ClientPackageId",
                table: "Bookings",
                column: "ClientPackageId",
                principalTable: "ClientPackages",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Packages_Services_ServiceId",
                table: "Packages",
                column: "ServiceId",
                principalTable: "Services",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_Bookings_BookingId",
                table: "Payments",
                column: "BookingId",
                principalTable: "Bookings",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_ClientPackages_ClientPackageId",
                table: "Payments",
                column: "ClientPackageId",
                principalTable: "ClientPackages",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Bookings_ClientPackages_ClientPackageId",
                table: "Bookings");

            migrationBuilder.DropForeignKey(
                name: "FK_Packages_Services_ServiceId",
                table: "Packages");

            migrationBuilder.DropForeignKey(
                name: "FK_Payments_Bookings_BookingId",
                table: "Payments");

            migrationBuilder.DropForeignKey(
                name: "FK_Payments_ClientPackages_ClientPackageId",
                table: "Payments");

            migrationBuilder.DropTable(
                name: "Subscriptions");

            migrationBuilder.DropIndex(
                name: "IX_Reviews_BusinessId_IsPublished_CreatedAt",
                table: "Reviews");

            migrationBuilder.DropIndex(
                name: "IX_Payments_ClientPackageId",
                table: "Payments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Payments_Target",
                table: "Payments");

            migrationBuilder.DropIndex(
                name: "IX_Packages_ServiceId",
                table: "Packages");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ClientPackages_Sessions",
                table: "ClientPackages");

            migrationBuilder.DropIndex(
                name: "IX_Bookings_ClientPackageId",
                table: "Bookings");

            migrationBuilder.DropColumn(
                name: "IsPublished",
                table: "Reviews");

            migrationBuilder.DropColumn(
                name: "ClientPackageId",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "Active",
                table: "Packages");

            migrationBuilder.DropColumn(
                name: "ServiceId",
                table: "Packages");

            migrationBuilder.DropColumn(
                name: "PricePaid",
                table: "ClientPackages");

            migrationBuilder.DropColumn(
                name: "SessionsTotal",
                table: "ClientPackages");

            migrationBuilder.DropColumn(
                name: "ClientPackageId",
                table: "Bookings");

            migrationBuilder.AlterColumn<Guid>(
                name: "BookingId",
                table: "Payments",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Reviews_BusinessId",
                table: "Reviews",
                column: "BusinessId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ClientPackages_Sessions",
                table: "ClientPackages",
                sql: "[SessionsLeft] >= 0");

            migrationBuilder.AddForeignKey(
                name: "FK_Payments_Bookings_BookingId",
                table: "Payments",
                column: "BookingId",
                principalTable: "Bookings",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }
    }
}
