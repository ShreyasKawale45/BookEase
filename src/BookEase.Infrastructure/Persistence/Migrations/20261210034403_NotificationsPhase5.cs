using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BookEase.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class NotificationsPhase5 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Reminders_Bookings_BookingId",
                table: "Reminders");

            migrationBuilder.DropIndex(
                name: "IX_Reminders_BusinessId",
                table: "Reminders");

            migrationBuilder.AlterColumn<string>(
                name: "Template",
                table: "Reminders",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(1000)",
                oldMaxLength: 1000,
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "BookingId",
                table: "Reminders",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<byte>(
                name: "Attempts",
                table: "Reminders",
                type: "tinyint",
                nullable: false,
                defaultValue: (byte)0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "BookingStartAt",
                table: "Reminders",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DedupeKey",
                table: "Reminders",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<byte>(
                name: "Kind",
                table: "Reminders",
                type: "tinyint",
                nullable: false,
                defaultValue: (byte)0);

            migrationBuilder.AddColumn<string>(
                name: "LastError",
                table: "Reminders",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Recipient",
                table: "Reminders",
                type: "nvarchar(256)",
                maxLength: 256,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Subject",
                table: "Reminders",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Reminders_BusinessId_DedupeKey",
                table: "Reminders",
                columns: new[] { "BusinessId", "DedupeKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Reminders_BusinessId_SendAt",
                table: "Reminders",
                columns: new[] { "BusinessId", "SendAt" });

            migrationBuilder.AddForeignKey(
                name: "FK_Reminders_Bookings_BookingId",
                table: "Reminders",
                column: "BookingId",
                principalTable: "Bookings",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Reminders_Bookings_BookingId",
                table: "Reminders");

            migrationBuilder.DropIndex(
                name: "IX_Reminders_BusinessId_DedupeKey",
                table: "Reminders");

            migrationBuilder.DropIndex(
                name: "IX_Reminders_BusinessId_SendAt",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "Attempts",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "BookingStartAt",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "DedupeKey",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "Kind",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "LastError",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "Recipient",
                table: "Reminders");

            migrationBuilder.DropColumn(
                name: "Subject",
                table: "Reminders");

            migrationBuilder.AlterColumn<string>(
                name: "Template",
                table: "Reminders",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(4000)",
                oldMaxLength: 4000,
                oldNullable: true);

            migrationBuilder.AlterColumn<Guid>(
                name: "BookingId",
                table: "Reminders",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Reminders_BusinessId",
                table: "Reminders",
                column: "BusinessId");

            migrationBuilder.AddForeignKey(
                name: "FK_Reminders_Bookings_BookingId",
                table: "Reminders",
                column: "BookingId",
                principalTable: "Bookings",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }
    }
}
