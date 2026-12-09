using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BookEase.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PaymentsPhase4 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "PaidAt",
                table: "Payments",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "RefundedAmount",
                table: "Payments",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "DepositAmount",
                table: "Bookings",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.CreateIndex(
                name: "IX_Payments_BusinessId_PaidAt",
                table: "Payments",
                columns: new[] { "BusinessId", "PaidAt" },
                filter: "[PaidAt] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Payments_Refunded",
                table: "Payments",
                sql: "[RefundedAmount] >= 0 AND [RefundedAmount] <= [Amount]");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Payments_BusinessId_PaidAt",
                table: "Payments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Payments_Refunded",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "PaidAt",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "RefundedAmount",
                table: "Payments");

            migrationBuilder.DropColumn(
                name: "DepositAmount",
                table: "Bookings");
        }
    }
}
