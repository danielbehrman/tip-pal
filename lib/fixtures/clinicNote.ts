// Fake clinic export for tests only. Every person, number and place is invented.
// Laid out like a real plan-of-care export: letterhead, patient block, assessment,
// food and medication sections, next visit, signature.
export const FAKE_CLINIC_NOTE = `Riverside Allergy & Immunology Clinic
1200 Harbor Blvd, Suite 300, Seattle, WA 98101
Phone: (206) 555-0142   Fax: (206) 555-0199

PLAN OF CARE
Patient: Mia Rodriguez-Hale
DOB: 03/14/2019
MRN: 88412037
Patient ID: TIP-55821
Address: 4417 Maple Crest Lane, Bellevue, WA 98004
Parent/Guardian: Carla Rodriguez-Hale
Phone: 425-555-0188
Email: carla.hale@example.com
Provider: Dr. Priya Natarajan, MD
Nurse: Owen Lindqvist, RN
Visit date: 11/20/2026
Visit: Visit 11

Assessment
Mia tolerated today's challenge well with no reaction observed during the observation period.
Mother reports good adherence at home.

MAINTENANCE FOODS - DAILY
Peanut butter 1 tsp
Cashew 2 pieces
Sesame seed 1/4 tsp - crush before serving
Continue Mia's cashew at 2 pieces every morning
Mia should keep eating these foods every single morning with breakfast

Weekly
Almond flour 2 tbsp

3 / Week
Egg (baked) 1 muffin

TREATMENT FOODS
Walnut powder
Week 1: 50 mg
Week 2: 100 mg
Week 3: 150 mg - continue at final dose

Recommended Foods
Pistachio 3-5x/week 5 pieces

Daily Medications
Cetirizine 5 mg once daily
Questions? Call Dr. Natarajan at 206-555-0142

Scenario Kit
EpiPen Jr 0.15 mg as needed for anaphylaxis

Next visit: (Visit #12) 01/14/2027 at 9:30 AM with Dr. Natarajan

Electronically signed by Priya Natarajan, MD on 11/20/2026 4:12 PM
Owen Lindqvist, RN
`

/** Every identifier in the fake note. None may appear in anything sent off the device. */
export const FAKE_NOTE_IDENTIFIERS = [
  "Mia", "Rodriguez", "Hale", "Carla", "Priya", "Natarajan", "Owen", "Lindqvist",
  "03/14/2019", "88412037", "TIP-55821", "55821",
  "4417", "Maple Crest", "Bellevue", "98004", "98101", "Harbor", "Riverside",
  "555-0142", "555-0199", "555-0188", "(206)", "425",
  "carla.hale@example.com", "example.com",
  "11/20/2026", "Mother",
]
