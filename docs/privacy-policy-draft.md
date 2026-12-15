# Tip Pal Privacy Policy

DRAFT. Do not publish until every item in "Before publishing" at the bottom is true.

Effective: December 14, 2026

Tip Pal is a dosing schedule tracker for parents and guardians. It is run by an individual developer, Daniel Behrman, in Washington State. It is for adults 18 and over. It is not a medical device and is not affiliated with the Food Allergy Institute or the Tolerance Induction Program.

## The short version
- We store your email, your child's schedule and dosing history, and your child's first name and photo only if you choose to add them.
- We do not ask for or store dates of birth, addresses, phone numbers, record numbers or provider names.
- AI is used only to turn the plan text you paste into a schedule.
- We do not sell your data, show ads or use analytics trackers.

## Consumer health data we collect
| What | Where it comes from | Why |
|---|---|---|
| Email address and password (password stored only in hashed form) | You | Sign in and password reset |
| Child's first name and photo (optional) | You | Show whose schedule you are viewing |
| Foods, medications, doses, units and preparation notes | Plan text you paste, or your own entries | Build your daily schedule |
| Dosing history, week and day position, skipped days, reaction ramp history | Your check-offs and edits | Track progress and buffer days |
| Visit number, next appointment date, whether you fly to visits | Your plan or you | Count days to your visit |
| Reminder times, time zone and browser notification address (web only, if you turn reminders on) | You and your browser | Send reminders |

This information can reveal that your child has food allergies and is in treatment. Treat your login accordingly.

Our hosting providers also process technical data such as IP address and request time to run and secure the service.

We collect and use this data only to provide the features you ask for.

## Schedule parsing and AI
1. You paste the food, medication and next visit parts of your plan. Please do not paste patient details.
2. On your device, Tip Pal keeps only those parts and removes identifiers it detects.
3. You see exactly what will be sent and choose whether to send it.
4. The text passes through our server to Anthropic, our AI provider.
5. We save only the resulting schedule. We do not save or log the text you pasted.

No automated filter is perfect. Check the preview before you send. If you would rather not use AI, you can enter foods by hand.

Anthropic deletes API inputs and outputs within 30 days, or longer if content is flagged for safety review.

## Who processes your data
| Provider | What it does | What it receives |
|---|---|---|
| Supabase | Database, sign in, photo storage | Everything in the table above |
| Vercel | Runs our website and server | Requests to the server, including plan text during parsing and photos during upload |
| Anthropic | Reads pasted plan text | Only the previewed plan text |
| Resend | Sends account emails (confirm your address, reset your password, account deleted) | Your email address and the email's text |
| Your browser's push service (web only) | Delivers reminders | Reminder messages, which can include your child's first name |

Resend keeps sent emails and their logs for 30 days.

We share data with no one else, unless the law requires it. We do not sell it.

Apple handles TestFlight. If you send beta feedback or screenshots, Apple passes them to us with your device details. Check screenshots for anything you do not want us to see.

## How long we keep it
We keep your data until you delete it. You can delete your account and all its data in Settings.

If you share a family with another account, the family's schedule, history, name and photo stay for the other account until the last member deletes their account.

## Your choices and rights
You can ask to:
- confirm what we hold about you and get a copy, including a list of who it was shared with
- correct it
- delete your account and all its data, in Settings or by email (in a shared family, only your own sign-in and profile are removed)
- withdraw your consent

The name and photo are optional, and you can remove them at any time.

Email support@behrman.dev from your account address. We respond within 45 days. If we need up to 45 more days, we will tell you why. When you delete your account, your sign-in and profile are deleted from our database immediately. If you are the last member of your family, all of the family's data is deleted at the same time. If other members remain, the family's records stay for them. We tell our providers to delete it too.

If we decline a request, reply with "Appeal" in the subject line. We will answer in writing within 45 days. If your appeal is denied, you can contact the Washington State Attorney General.

## Security
Data is encrypted in transit, and access rules limit each account to its own family's data. No system is perfectly secure. If a breach affects your data, we will notify you as the law requires.

## Changes
We will post changes here with a new date. We will ask for your consent before collecting or sharing new kinds of data, or using data for a new purpose.

## Contact
support@behrman.dev

---

## Before publishing (delete this section)
- [ ] No one can read family data without signing in
- [ ] A user cannot change which family they belong to
- [ ] Photos are private, and upload and parse require sign in
- [ ] Name is optional, and name and photo can both be removed
- [ ] On-device section filter, identifier removal and send preview are live
- [ ] AI consent is asked and recorded before the first parse
- [ ] Pasted text is not logged anywhere (check server and Vercel logs)
- [ ] Only known schedule fields are saved from the AI response
- [ ] Foods and medications can be entered by hand without AI
- [ ] Delete Account in Settings removes everything, including photo storage
- [ ] Confirm your Anthropic account has default retention and no data sharing or training opt-in
- [ ] Confirm what Supabase backups exist on your plan
- [ ] Resend retention (30 days for sent emails and logs on Free, Pro and Scale) checked against resend.com/security/gdpr on 2026-12-08; recheck before publishing
- [ ] Someone qualified reviews this against Washington's My Health My Data Act
