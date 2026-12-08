import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout } from 'lucide-react';

/*
 * Privacy notice   /privacy   (public)
 * Keep the version in step with PrivacyRules.CurrentVersion on the server: changing it there asks
 * every user to accept again.
 */

const VERSION = '2026-12';

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mt-8">
    <h2 className="text-lg font-bold text-[#1B2B22]">{title}</h2>
    <div className="mt-2 space-y-2 text-sm leading-relaxed text-[#37463D]">{children}</div>
  </section>
);

export const PrivacyNoticePage: React.FC = () => (
  <div className="min-h-screen bg-[#F5F8F5]">
    <header className="border-b border-[#DDE5DE] bg-white">
      <div className="mx-auto flex max-w-3xl items-center gap-2 px-6 py-4">
        <Sprout className="w-5 h-5 text-[#1E6B45]" />
        <span className="font-bold text-[#1B2B22]">AgriFlow</span>
      </div>
    </header>

    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-[28px] font-bold text-[#1B2B22]">Privacy notice</h1>
      <p className="mt-1 text-sm text-[#637169]">Version {VERSION}</p>

      <p className="mt-6 text-sm leading-relaxed text-[#37463D]">
        AgriFlow connects farms with buyers. To do that we need some information about you. This notice explains what
        we keep, why, who can see it, and what you can do about it. We follow Rwanda's law on the protection of
        personal data and privacy (Law N° 058/2021).
      </p>

      <Section title="What we keep">
        <ul className="list-disc pl-5 space-y-1">
          <li>Your account: name, email, phone number, role and, for buyers, job title.</li>
          <li>
            For farms: farm name, National ID number, land UPI, location (province to village), main crops, farm size,
            cooperative and preferred language.
          </li>
          <li>For businesses: business name, type, RDB company code, address, city and phone.</li>
          <li>Documents you upload for verification, such as a land title, ID photo or RDB certificate.</li>
          <li>Your seed stock, plantings, harvests, listings, orders, invoices and payment references.</li>
          <li>
            A record of important actions in your account (for example sign-ins, orders and changes), with the internet
            address (IP) they came from, and every sign-in attempt, including failed ones.
          </li>
        </ul>
      </Section>

      <Section title="Why we keep it">
        <ul className="list-disc pl-5 space-y-1">
          <li>To check that farms and businesses are real before they trade.</li>
          <li>To run the marketplace: listings, orders, deliveries, invoices and payments.</li>
          <li>To settle disputes and prevent fraud.</li>
          <li>To keep accounts safe: spotting password guessing and locking sign-in after repeated failures.</li>
          <li>To keep the business records the law asks for.</li>
        </ul>
      </Section>

      <Section title="Who can see it">
        <ul className="list-disc pl-5 space-y-1">
          <li>Buyers see a farm's name, district and listings, and what it delivered to them.</li>
          <li>Farms see the name of the business that ordered and where to deliver.</li>
          <li>A field agent sees the records of the farms they are assigned to and helps.</li>
          <li>AgriFlow administrators see what they need to verify accounts, settle disputes and confirm payments.</li>
        </ul>
        <p>We do not sell your information or share it for advertising.</p>
      </Section>

      <Section title="How we protect it">
        <p>
          National ID numbers are stored encrypted and shown masked. Uploaded documents are private: only you and
          administrators can open them. Every request to AgriFlow is encrypted in transit.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          We keep your information while your account is open. Orders, invoices and payments are kept for as long as
          the law requires business records to be kept, even after an account is closed or deleted, but without your
          name or contact details once your data is deleted.
        </p>
      </Section>

      <Section title="Your choices">
        <ul className="list-disc pl-5 space-y-1">
          <li>See and correct your details on your Account page.</li>
          <li>Download a copy of your data from your Account page.</li>
          <li>
            Ask for your data to be deleted from your Account page. An administrator checks there are no open orders or
            unpaid invoices, then deletes your name, contact details, ID number, land UPI and documents.
          </li>
          <li>Close your account at any time.</li>
        </ul>
        <p>Farms registered by a field agent can ask their agent or AgriFlow to do any of this for them.</p>
      </Section>

      <Section title="Contact">
        <p>Questions about your data? Contact AgriFlow support, or ask your field agent.</p>
      </Section>

      <p className="mt-10 text-sm">
        <Link to="/login" className="font-semibold text-[#1E6B45] hover:underline">Back to AgriFlow</Link>
      </p>
    </main>
  </div>
);
