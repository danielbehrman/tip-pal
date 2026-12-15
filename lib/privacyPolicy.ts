// D13: the privacy policy shown in the app. Text matches docs/privacy-policy-draft.md
// (without its DRAFT line and its "Before publishing" checklist); lib/privacyPolicy.test.ts
// checks every line of the draft is here. Change the draft and this together.

import { SUPPORT_EMAIL } from "./contact"

export const PRIVACY_EFFECTIVE = "December 14, 2026"

export type Block =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }

export interface Section {
  heading: string | null
  blocks: Block[]
}

export const PRIVACY_TITLE = "Tip Pal Privacy Policy"

export const PRIVACY_SECTIONS: Section[] = [
  {
    heading: null,
    blocks: [
      { kind: "p", text: "Tip Pal is a dosing schedule tracker for parents and guardians. It is run by an individual developer, Daniel Behrman, in Washington State. It is for adults 18 and over. It is not a medical device and is not affiliated with the Food Allergy Institute or the Tolerance Induction Program." },
    ],
  },
  {
    heading: "The short version",
    blocks: [
      {
        kind: "ul",
        items: [
          "We store your email, your child's schedule and dosing history, and your child's first name and photo only if you choose to add them.",
          "We do not ask for or store dates of birth, addresses, phone numbers, record numbers or provider names.",
          "AI is used only to turn the plan text you paste into a schedule.",
          "We do not sell your data, show ads or use analytics trackers.",
        ],
      },
    ],
  },
  {
    heading: "Consumer health data we collect",
    blocks: [
      {
        kind: "table",
        head: ["What", "Where it comes from", "Why"],
        rows: [
          ["Email address and password (password stored only in hashed form)", "You", "Sign in and password reset"],
          ["Child's first name and photo (optional)", "You", "Show whose schedule you are viewing"],
          ["Foods, medications, doses, units and preparation notes", "Plan text you paste, or your own entries", "Build your daily schedule"],
          ["Dosing history, week and day position, skipped days, reaction ramp history", "Your check-offs and edits", "Track progress and buffer days"],
          ["Visit number, next appointment date, whether you fly to visits", "Your plan or you", "Count days to your visit"],
          ["Reminder times, time zone and browser notification address (web only, if you turn reminders on)", "You and your browser", "Send reminders"],
        ],
      },
      { kind: "p", text: "This information can reveal that your child has food allergies and is in treatment. Treat your login accordingly." },
      { kind: "p", text: "Our hosting providers also process technical data such as IP address and request time to run and secure the service." },
      { kind: "p", text: "We collect and use this data only to provide the features you ask for." },
    ],
  },
  {
    heading: "Schedule parsing and AI",
    blocks: [
      {
        kind: "ol",
        items: [
          "You paste the food, medication and next visit parts of your plan. Please do not paste patient details.",
          "On your device, Tip Pal keeps only those parts and removes identifiers it detects.",
          "You see exactly what will be sent and choose whether to send it.",
          "The text passes through our server to Anthropic, our AI provider.",
          "We save only the resulting schedule. We do not save or log the text you pasted.",
        ],
      },
      { kind: "p", text: "No automated filter is perfect. Check the preview before you send. If you would rather not use AI, you can enter foods by hand." },
      { kind: "p", text: "Anthropic deletes API inputs and outputs within 30 days, or longer if content is flagged for safety review." },
    ],
  },
  {
    heading: "Who processes your data",
    blocks: [
      {
        kind: "table",
        head: ["Provider", "What it does", "What it receives"],
        rows: [
          ["Supabase", "Database, sign in, photo storage", "Everything in the table above"],
          ["Vercel", "Runs our website and server", "Requests to the server, including plan text during parsing and photos during upload"],
          ["Anthropic", "Reads pasted plan text", "Only the previewed plan text"],
          ["Resend", "Sends account emails (confirm your address, reset your password, account deleted)", "Your email address and the email's text"],
          ["Your browser's push service (web only)", "Delivers reminders", "Reminder messages, which can include your child's first name"],
        ],
      },
      { kind: "p", text: "Resend keeps sent emails and their logs for 30 days." },
      { kind: "p", text: "We share data with no one else, unless the law requires it. We do not sell it." },
      { kind: "p", text: "Apple handles TestFlight. If you send beta feedback or screenshots, Apple passes them to us with your device details. Check screenshots for anything you do not want us to see." },
    ],
  },
  {
    heading: "How long we keep it",
    blocks: [
      { kind: "p", text: "We keep your data until you delete it. You can delete your account and all its data in Settings." },
      { kind: "p", text: "If you share a family with another account, the family's schedule, history, name and photo stay for the other account until the last member deletes their account." },
    ],
  },
  {
    heading: "Your choices and rights",
    blocks: [
      { kind: "p", text: "You can ask to:" },
      {
        kind: "ul",
        items: [
          "confirm what we hold about you and get a copy, including a list of who it was shared with",
          "correct it",
          "delete your account and all its data, in Settings or by email (in a shared family, only your own sign-in and profile are removed)",
          "withdraw your consent",
        ],
      },
      { kind: "p", text: "The name and photo are optional, and you can remove them at any time." },
      { kind: "p", text: `Email ${SUPPORT_EMAIL} from your account address. We respond within 45 days. If we need up to 45 more days, we will tell you why. When you delete your account, your sign-in and profile are deleted from our database immediately. If you are the last member of your family, all of the family's data is deleted at the same time. If other members remain, the family's records stay for them. We tell our providers to delete it too.` },
      { kind: "p", text: "If we decline a request, reply with \"Appeal\" in the subject line. We will answer in writing within 45 days. If your appeal is denied, you can contact the Washington State Attorney General." },
    ],
  },
  {
    heading: "Security",
    blocks: [{ kind: "p", text: "Data is encrypted in transit, and access rules limit each account to its own family's data. No system is perfectly secure. If a breach affects your data, we will notify you as the law requires." }],
  },
  {
    heading: "Changes",
    blocks: [{ kind: "p", text: "We will post changes here with a new date. We will ask for your consent before collecting or sharing new kinds of data, or using data for a new purpose." }],
  },
  {
    heading: "Contact",
    blocks: [{ kind: "p", text: SUPPORT_EMAIL }],
  },
]
