import type { FastifyInstance } from 'fastify';
import { page } from '../availability/routes';

/**
 * Terms of use and privacy policy, as public pages on the web origin (not under /api).
 * The app links here from profile setup and from the Profile screen, and the store listing points here too.
 *
 * This is a plain-language draft for launch. Have it reviewed before the app store submission.
 */
const UPDATED = '1 December 2026';

const TERMS = `<p class="kicker">Terms of use</p><h1>Using Spark</h1>
<p class="muted">Last updated ${UPDATED}</p>
<h2>Who can use Spark</h2>
<p>You must be 18 or older. Spark asks for your birthday when you set up your profile, and you can only join or host a Spark with an adult birthday.</p>
<h2>Your account</h2>
<p>You sign in with your phone number. Keep your phone secure, and tell us if someone else uses your account. You can delete your account from the Profile screen.</p>
<h2>Meeting people in person</h2>
<p>Spark helps people find and meet at real places. Hosts and attendees are responsible for their own safety. Check a Spark's details before you go, meet in public places, and tell someone where you are going.</p>
<p><strong>Spark does not replace emergency services.</strong> If someone is in danger, call <strong>112</strong> (India's emergency number) first. The SOS button in a Spark alerts the host; it does not contact the police.</p>
<h2>What you must not do</h2>
<p>Do not harass, threaten, or abuse anyone. Do not post false or misleading Sparks, sell tickets, or use Spark for anything illegal. Do not create fake profiles or pose as someone else. We can remove content and suspend accounts that break these rules.</p>
<h2>Paid features</h2>
<p>Spark Pro and Featured Sparks are paid through Razorpay. Prices are shown in the app before you pay. Payments are not refundable except where the law requires it or where we failed to deliver a paid feature.</p>
<h2>Reports and blocks</h2>
<p>You can report a Spark, a person, or a message, and you can block someone. Reports are read by our team. We may act on them without telling the person who reported.</p>
<h2>Liability</h2>
<p>Spark is provided as it is. We are not responsible for what happens between people who meet through Spark, to the extent the law allows.</p>
<h2>Changes and law</h2>
<p>We may update these terms. We will tell you in the app when we make a material change. These terms are governed by the laws of India.</p>
<p class="muted"><a href="/privacy">Read the privacy policy</a></p>`;

const PRIVACY = `<p class="kicker">Privacy policy</p><h1>What Spark keeps, and why</h1>
<p class="muted">Last updated ${UPDATED}</p>
<h2>What we collect</h2>
<ul>
<li><strong>Account:</strong> your phone number, name, birthday, gender, and optional photo, bio, interests and profile prompts.</li>
<li><strong>Location:</strong> when you allow it, to show Sparks near you, check you in at a venue, and share your live location with a friend during a Spark. Your phone's location is only sent when you use these features.</li>
<li><strong>Activity:</strong> the Sparks you join, host, save, or are interested in; your chat messages in a Spark; your ratings and reviews; and any reports you make.</li>
<li><strong>Safety:</strong> if you send an SOS, the Spark, the time, and your location if your phone shares it, so the host can see what is happening.</li>
<li><strong>Devices:</strong> a push token, so we can send notifications you have turned on, and basic error reports to fix crashes.</li>
<li><strong>Payments:</strong> payment status and IDs from Razorpay. We do not store card or bank details.</li>
</ul>
<h2>Who can see what</h2>
<p>Other people see your name, photo, bio, interests, and your trust signals (verified phone, photo, host rating). Hosts see who has joined their Spark and your check-in. Your exact location is shared only with the people you choose, through a link you send, and only during a Spark.</p>
<h2>What we use it for</h2>
<p>To run Spark: finding Sparks, joining, chat, check-ins, safety features, reminders, payments, preventing abuse, and keeping the app working. We do not sell your personal data, and we do not use it for advertising.</p>
<h2>Services we use</h2>
<p>We host Spark on our servers. We use Razorpay for payments, push notification services to deliver notifications, and a routing service to work out walking distances.</p>
<h2>How long we keep it</h2>
<p>We keep your account while you use Spark. When you delete your account, we delete your profile and personal details. Some records, such as payment records and reports, may be kept for longer where the law requires it.</p>
<h2>Your choices</h2>
<p>You can turn location off in your phone's settings, choose which notifications you get in the app, block people, and delete your account from the Profile screen. You can also ask us what we hold about you through Send feedback in the app.</p>
<h2>Children</h2>
<p>Spark is not for anyone under 18.</p>
<h2>Changes</h2>
<p>We will tell you in the app when this policy changes in a way that matters to you.</p>
<p class="muted"><a href="/terms">Read the terms of use</a></p>`;

export function registerLegalPages(app: FastifyInstance): void {
  app.get('/terms', async (_req, reply) => reply.header('content-type', 'text/html; charset=utf-8').send(page('Spark terms of use', TERMS)));
  app.get('/privacy', async (_req, reply) => reply.header('content-type', 'text/html; charset=utf-8').send(page('Spark privacy policy', PRIVACY)));
}
