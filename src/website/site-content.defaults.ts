import { FaqGroup } from './site-content.schema';

const lines = (...parts: string[]) => parts.join('\n');

/** Starting drafts. Admins edit all of this in Settings. Anything only the institute can decide is in [square brackets]. */
export const DEFAULT_SITE_CONTENT = {
  hero: {
    headline: 'From your first line of Python to your first machine learning model.',
    intro:
      'Learn AI the practical way. A short placement test shows where you should start, live classes keep you moving, and you can pay in parts.',
  },
  about: lines(
    '## Why AI-BBI exists',
    '',
    'Artificial intelligence is changing how work gets done in Nigeria and everywhere else. Most people who want to learn it face the same problems: courses priced in foreign currency, material that assumes you already code, and nobody to ask when you get stuck.',
    '',
    'AI-BBI was set up to fix that. We teach AI from the ground up, priced in naira, with instructors who mark your work and live classes where you can ask questions.',
    '',
    '## How we teach',
    '',
    'Everyone starts with a short placement test, so you begin at the level that fits you instead of repeating what you know. Each week brings short videos, readings, exercises and a live class. You build real projects, get feedback on them, and finish with a certificate anyone can check.',
    '',
    '## Who is behind AI-BBI',
    '',
    '[Write a few sentences about the founder and the team: who you are, what you have built or taught before, and why you started AI-BBI.]'
  ),
  faqs: [
    { group: FaqGroup.FEES, question: 'Can I pay in instalments?', answer: 'Yes. Cohort fees can be paid in up to three parts. The first part confirms your place and is due within 14 days of your offer. Each later part has its own due date, and we remind you before it is due.' },
    { group: FaqGroup.FEES, question: 'How do I pay?', answer: 'All payments go through Paystack, so you can pay by card, bank transfer or USSD. You get a receipt straight away and can see every payment on your Payments page.' },
    { group: FaqGroup.FEES, question: 'Can I get a refund?', answer: 'Read our refund policy for the full details. If you have a problem with a payment, contact us and we will help.' },
    { group: FaqGroup.LEARNING, question: 'Do I need to know how to code?', answer: 'No. AI Foundations starts from zero. If you already know some Python, the placement test notices and you start further along.' },
    { group: FaqGroup.LEARNING, question: 'What is the placement test?', answer: 'A short set of questions taken when you apply to a cohort. It checks what you already know so you start at the right level. You can skip it and start at the beginning.' },
    { group: FaqGroup.LEARNING, question: 'What is the difference between self-paced and a cohort?', answer: 'Self-paced means you learn on your own schedule with 12 months of access, and classmates review your projects. A cohort learns together week by week, with live classes, deadlines and instructors who mark your work.' },
    { group: FaqGroup.LEARNING, question: 'What do I need to take part?', answer: 'A laptop and an internet connection. You can watch lessons and read on a phone, but you will need a laptop for coding exercises and projects.' },
    { group: FaqGroup.LEARNING, question: 'What if I miss a live class?', answer: 'Recordings are added to your schedule after each class. Attendance still counts, so tell your coordinator if you have to miss one.' },
    { group: FaqGroup.CERTIFICATES, question: 'Do I get a certificate?', answer: 'Yes. When you complete a course or programme you receive a certificate with its own number. Employers can check it on our website.' },
    { group: FaqGroup.ROBOTICS, question: 'Who is the robotics bootcamp for?', answer: 'Anyone curious about building things with electronics and code, including secondary school students. No experience is needed. [Add any age limits and whether a parent needs to register younger learners.]' },
  ],
  legal: {
    privacy: lines(
      '## Privacy notice',
      '',
      'This notice explains what personal data AI-BBI collects, why, and your rights under the Nigeria Data Protection Act 2023.',
      '',
      '## What we collect',
      '',
      '- Your name, email address and phone number when you create an account or contact us.',
      '- What you tell us when you apply, such as your education and experience.',
      '- Your learning activity: lessons completed, work handed in, grades and attendance.',
      '- Payment records. Card details are handled by Paystack and never reach us.',
      '',
      '## Why we use it',
      '',
      'To run your account, teach and assess you, process payments, issue certificates, and contact you about your learning. We do not sell your data.',
      '',
      '## Who we share it with',
      '',
      'Only the services we need to run AI-BBI: Paystack for payments, Cloudinary for file storage, our email provider, and our hosting providers. [Confirm this list before publishing.]',
      '',
      '## How long we keep it',
      '',
      '[Say how long you keep account, learning and payment records. Certificate records are usually kept so they can always be checked.]',
      '',
      '## Your rights',
      '',
      'You can ask to see, correct or delete your data, or object to how we use it. Contact [privacy contact email]. You can also complain to the Nigeria Data Protection Commission.'
    ),
    terms: lines(
      '## Terms of use',
      '',
      'By creating an account or paying for a course or programme, you agree to these terms.',
      '',
      '## Your account',
      '',
      'Keep your sign-in details to yourself. You are responsible for what happens on your account.',
      '',
      '## Honest work',
      '',
      'Work you hand in must be your own. Copying, sharing answers to graded work, or getting someone else to do it can lead to a fail mark or removal from the programme. [Describe your process for handling this.]',
      '',
      '## Course material',
      '',
      'Lessons, videos and files are for your own learning. Do not share or resell them.',
      '',
      '## Fees and access',
      '',
      'Prices are in naira. Programme access lasts for the period shown when you pay. If an instalment is more than 14 days overdue, access to programme courses pauses until it is paid. Your progress is kept.',
      '',
      '## Changes',
      '',
      'We may update these terms and will tell you about important changes. [Add the governing law, the institute name as registered, and your registered address.]'
    ),
    refunds: lines(
      '## Refund policy',
      '',
      '[Decide your refund rules before publishing. Common choices are set out below; replace the brackets with your own.]',
      '',
      '## Short courses',
      '',
      'You can ask for a refund within [number] days of buying a course if you have completed less than [percentage] of it.',
      '',
      '## Programmes and cohorts',
      '',
      'Before the cohort starts: [full refund, or refund minus a fee of ...]. After the cohort starts: [rule]. Instalments not yet paid are not charged if you withdraw.',
      '',
      '## How to ask',
      '',
      'Contact us at [refunds contact email] with your name and payment reference. Approved refunds go back to the original payment method within [number] working days.'
    ),
  },
};

/** Starting wording that is no longer true. A database filled before it changed still holds it. */
const RETIRED_WORDING: { from: string; to: string }[] = [
  { from: 'Learn AI the practical way, online or at our lab in Lekki.', to: 'Learn AI the practical way.' },
  {
    from: lines(
      '',
      '',
      '## Our lab',
      '',
      'Our lab in Lekki, Lagos is where cohort lab days and the robotics bootcamp take place. [Add what learners will find there: equipment, opening hours, how to get there.]'
    ),
    to: '',
  },
];

/** Swaps retired starting wording for the current one. Anything an admin wrote stays as it is. */
export function withoutRetiredWording(text: string): string {
  return RETIRED_WORDING.reduce((current, { from, to }) => current.replace(from, to), text);
}
