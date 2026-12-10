using BookEase.Application.Common.Models;
using BookEase.Domain.Enums;

namespace BookEase.Infrastructure.Persistence.Seed;

internal sealed record DemoStaff(string Name, string Color, string? Bio = null);

internal sealed record DemoService(
    string Name, string Category, int DurationMin, decimal Price, string? Description = null, int BufferMin = 0,
    DepositType DepositType = DepositType.None, decimal DepositValue = 0, int[]? StaffIndexes = null);

internal sealed record DemoClient(string Name, string Phone, string? Email, string[] Tags, Dictionary<string, object?> Fields);

internal sealed record DemoBusiness(
    string Slug, string Name, Trade Trade, string OwnerName, string City, string Address, string Phone,
    HoursRangeDto[] Hours, DemoStaff[] Staff, DemoService[] Services, DemoClient[] Clients);

/// <summary>Demo content for all six trades. Client custom-field keys match each trade's intakeFields
/// keys in the Angular theme registry (web/src/app/themes).</summary>
internal static class DemoData
{
    private static HoursRangeDto[] Week(int[] days, string start, string end) =>
        days.Select(d => new HoursRangeDto(d, start, end)).ToArray();

    private static readonly int[] MonSat = [1, 2, 3, 4, 5, 6];
    private static readonly int[] TueSun = [0, 2, 3, 4, 5, 6];
    private static readonly int[] AllWeek = [0, 1, 2, 3, 4, 5, 6];

    /// <summary>Reminder wording per trade, copied from copy.reminderTemplate in the Angular theme registry.</summary>
    public static readonly IReadOnlyDictionary<Trade, string> ReminderTemplates = new Dictionary<Trade, string>
    {
        [Trade.Salon] = "Hi {client_name}, a reminder of your {service} at {business} on {date} at {time}. See you soon! Manage: {link}",
        [Trade.Physio] = "Hello {client_name}, this is a reminder of your {service} at {business} on {date} at {time}. Please wear comfortable clothing. Manage: {link}",
        [Trade.Tutor] = "Hi {client_name}, your {service} at {business} is on {date} at {time}. Bring your notebook and doubts! Manage: {link}",
        [Trade.Driving] = "Hi {client_name}, your {service} with {business} is on {date} at {time}. Please carry your learner licence. Manage: {link}",
        [Trade.Detailing] = "Hi {client_name}, your {service} at {business} is booked for {date} at {time}. Please remove valuables from the car. Manage: {link}",
        [Trade.Pet] = "Hi {client_name}! A reminder of {service} at {business} on {date} at {time}. Please bring the vaccination card. Manage: {link}"
    };

    public static readonly DemoBusiness[] All =
    [
        new("glow-studio", "Glow Studio", Trade.Salon, "Aarti Kapoor", "Mumbai", "14 Hill Road, Bandra West", "+91 98200 11001",
            Week(TueSun, "10:00", "20:00"),
            [new("Aarti Kapoor", "#C2185B", "Creative director, colour specialist"), new("Meera Joshi", "#F59E0B", "Senior stylist"), new("Rohan Das", "#7C3AED", "Skin & bridal")],
            [
                new("Haircut & styling", "Hair", 45, 600, "Wash, cut and blow-dry", 15),
                new("Hair colour & gloss", "Colour", 90, 2400, "Global colour with gloss finish", 15, DepositType.Percent, 20, [0, 1]),
                new("Signature facial", "Skin", 60, 1500, "Deep cleanse, exfoliation and mask", 10, StaffIndexes: [2]),
                new("Bridal makeup", "Bridal", 180, 15000, "Trial included", 30, DepositType.Fixed, 5000, [0, 2]),
                new("Blow-dry", "Hair", 30, 500)
            ],
            [
                new("Ananya Rao", "+91 98201 22001", "ananya@example.com", ["regular"], new() { ["hairType"] = "Wavy", ["allergies"] = "None", ["patchTestDone"] = true }),
                new("Kavya Menon", "+91 98201 22002", null, ["bridal"], new() { ["hairType"] = "Straight", ["allergies"] = "PPD sensitivity", ["patchTestDone"] = true }),
                new("Ishita Shah", "+91 98201 22003", "ishita@example.com", [], new() { ["hairType"] = "Curly", ["patchTestDone"] = false }),
                new("Nikhil Bose", "+91 98201 22004", null, ["new"], new() { ["hairType"] = "Straight" })
            ]),

        new("revive-physio", "Revive Physio", Trade.Physio, "Dr. Shah", "Mumbai", "2nd Floor, Lokhandwala Complex, Andheri West", "+91 98200 11002",
            Week(MonSat, "09:00", "19:00"),
            [new("Dr. Shah", "#0E7C86", "MPT (Ortho), 12 years experience"), new("Dr. Iyer", "#7DD3C0", "MPT (Sports), ex-state cricket physio")],
            [
                new("Initial assessment", "Assessment", 45, 1200, "Full evaluation and treatment plan", 15),
                new("Follow-up session", "Treatment", 30, 800, "Manual therapy and exercise progression", 10),
                new("Sports rehab", "Treatment", 60, 1500, "Return-to-sport programme", 15, StaffIndexes: [1]),
                new("6-session pack", "Packages", 45, 4500, "Six follow-up sessions, valid 60 days", 10, DepositType.Percent, 50)
            ],
            [
                new("Rohan Mehta", "+91 98202 33001", "rohan@example.com", ["back"], new() { ["chiefComplaint"] = "Lower back pain", ["bodyArea"] = "Lower back", ["painLevel"] = 6, ["referral"] = "Self" }),
                new("Priya Nair", "+91 98202 33002", null, ["knee"], new() { ["chiefComplaint"] = "Knee pain on stairs", ["bodyArea"] = "Knee", ["painLevel"] = 5, ["referral"] = "Dr. Kulkarni (Ortho)" }),
                new("Amit Verma", "+91 98202 33003", "amit@example.com", ["package"], new() { ["chiefComplaint"] = "Frozen shoulder", ["bodyArea"] = "Shoulder", ["painLevel"] = 7, ["medicalNotes"] = "Diabetic" }),
                new("Sana Qureshi", "+91 98202 33004", null, [], new() { ["chiefComplaint"] = "Neck stiffness", ["bodyArea"] = "Neck", ["painLevel"] = 4 }),
                new("Karan Desai", "+91 98202 33005", "karan@example.com", ["sports"], new() { ["chiefComplaint"] = "Hamstring strain", ["bodyArea"] = "Thigh", ["painLevel"] = 5, ["referral"] = "Club coach" })
            ]),

        new("brightminds", "BrightMinds Coaching", Trade.Tutor, "Neha Kulkarni", "Pune", "Office 5, FC Road, Shivajinagar", "+91 98200 11003",
            Week(MonSat, "15:00", "21:00"),
            [new("Neha Kulkarni", "#4F46E5", "Mathematics, IIT-JEE foundation"), new("Arjun Rao", "#F59E0B", "Physics & Chemistry")],
            [
                new("Trial class", "Trial", 60, 0, "Free first class to meet the teacher"),
                new("Monthly batch — Maths", "Batches", 60, 3500, "12 classes a month, max 8 students", StaffIndexes: [0]),
                new("Monthly batch — Science", "Batches", 60, 3500, "12 classes a month, max 8 students", StaffIndexes: [1]),
                new("Doubt session", "1-on-1", 30, 400, "One-to-one doubt clearing")
            ],
            [
                new("Aditya Patil", "+91 98203 44001", null, ["grade-10"], new() { ["grade"] = "10", ["subject"] = "Mathematics", ["parentName"] = "Sunil Patil", ["parentPhone"] = "+91 98203 44101", ["school"] = "St. Vincent's" }),
                new("Riya Deshmukh", "+91 98203 44002", "riya@example.com", ["jee"], new() { ["grade"] = "11", ["subject"] = "Physics", ["parentName"] = "Meena Deshmukh", ["parentPhone"] = "+91 98203 44102", ["goals"] = "JEE Main 2027" }),
                new("Om Jagtap", "+91 98203 44003", null, ["trial"], new() { ["grade"] = "8", ["subject"] = "Science", ["parentName"] = "Rahul Jagtap", ["parentPhone"] = "+91 98203 44103" })
            ]),

        new("roadready", "RoadReady Driving School", Trade.Driving, "Vikram Singh", "Bengaluru", "80 Feet Road, Koramangala 4th Block", "+91 98200 11004",
            Week(AllWeek, "07:00", "19:00"),
            [new("Vikram Singh", "#F97316", "RTO-certified, 15 years"), new("Suresh Kumar", "#111827", "Automatic & EV specialist")],
            [
                new("Single lesson", "Lessons", 60, 700, "One-hour on-road lesson with pickup", 15),
                new("10-lesson pack", "Packages", 60, 6000, "Ten lessons, valid 45 days", 15, DepositType.Fixed, 2000),
                new("Mock driving test", "Tests", 45, 900, "RTO-route mock test with feedback", 15)
            ],
            [
                new("Sneha Reddy", "+91 98204 55001", "sneha@example.com", ["pack"], new() { ["licenceNumber"] = "KA01 2026 0012345", ["carType"] = "Manual", ["testDate"] = "2027-01-20", ["pickupAddress"] = "HSR Layout Sector 2" }),
                new("Farhan Ali", "+91 98204 55002", null, [], new() { ["licenceNumber"] = "KA03 2026 0098765", ["carType"] = "Automatic", ["pickupAddress"] = "Indiranagar 100 Ft Rd" }),
                new("Divya Gowda", "+91 98204 55003", null, ["test-soon"], new() { ["carType"] = "Manual", ["testDate"] = "2026-12-28", ["pickupAddress"] = "BTM 2nd Stage" })
            ]),

        new("aqua-armour", "Aqua Armour Studio", Trade.Detailing, "Imran Shaikh", "Mumbai", "Unit 3, Marol Industrial Estate, Andheri East", "+91 98200 11005",
            Week(TueSun, "09:00", "19:00"),
            [new("Imran Shaikh", "#22D3EE", "Ceramic & PPF certified"), new("Kevin D'Souza", "#A3E635", "Interior detailing")],
            [
                new("Exterior wash", "Wash", 45, 799, "Foam wash, dry, tyre shine", 15),
                new("Interior detail", "Detailing", 120, 1499, "Vacuum, steam clean, leather care", 15),
                new("Ceramic coating", "Protection", 480, 14999, "9H protection, 5-year warranty, 2-day cure", 30, DepositType.Percent, 25, [0]),
                new("Paint protection film", "Protection", 480, 45000, "Full-front PPF, self-healing", 30, DepositType.Fixed, 10000, [0])
            ],
            [
                new("Rahul Khanna", "+91 98205 66001", "rahul@example.com", ["ceramic"], new() { ["vehicleReg"] = "MH 02 AB 1234", ["makeModel"] = "Hyundai Creta", ["colour"] = "Abyss Black", ["pickupDrop"] = true }),
                new("Zoya Merchant", "+91 98205 66002", null, [], new() { ["vehicleReg"] = "MH 01 CD 5678", ["makeModel"] = "BMW 3 Series", ["colour"] = "Alpine White", ["pickupDrop"] = false }),
                new("Tejas Pawar", "+91 98205 66003", null, ["monthly-wash"], new() { ["vehicleReg"] = "MH 04 EF 9012", ["makeModel"] = "Tata Nexon EV", ["colour"] = "Teal Blue" })
            ]),

        new("pawfect", "Pawfect Grooming", Trade.Pet, "Meera Iyer", "Hyderabad", "Road No. 36, Jubilee Hills", "+91 98200 11006",
            Week(TueSun, "10:00", "19:00"),
            [new("Meera Iyer", "#16A34A", "Certified groomer, loves big dogs"), new("Kabir Sethi", "#FDBA74", "Cat & small-breed specialist")],
            [
                new("Bath & brush", "Bath", 60, 800, "Shampoo, blow-dry, brush-out", 15),
                new("Full groom", "Grooming", 120, 1200, "Bath, haircut, nails, ears", 15, DepositType.Fixed, 300),
                new("Nail trim", "Add-ons", 20, 300),
                new("De-shedding treatment", "Grooming", 90, 1500, "Undercoat removal for heavy shedders", 15)
            ],
            [
                new("Ritika Sen", "+91 98206 77001", "ritika@example.com", ["regular"], new() { ["petName"] = "Bruno", ["species"] = "Dog", ["breed"] = "Golden Retriever", ["weightKg"] = 32, ["ageYears"] = 4, ["vaccinationDate"] = "2026-08-15", ["temperament"] = "Friendly" }),
                new("Arjun Malhotra", "+91 98206 77002", null, [], new() { ["petName"] = "Misty", ["species"] = "Cat", ["breed"] = "Persian", ["weightKg"] = 4, ["ageYears"] = 2, ["temperament"] = "Nervous", ["allergies"] = "Oatmeal shampoo" }),
                new("Lakshmi Rao", "+91 98206 77003", null, ["new"], new() { ["petName"] = "Coco", ["species"] = "Dog", ["breed"] = "Shih Tzu", ["weightKg"] = 6, ["ageYears"] = 1, ["temperament"] = "Playful" })
            ])
    ];
}
