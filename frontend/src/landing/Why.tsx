import { Reveal, Section } from "./ui";

const ROWS = [
  {
    problem: "Paid up front",
    before: "The funder carries all the risk. If the work stops halfway, the money is already gone.",
    termul: "Money leaves the grant one milestone at a time, and only after the reviewer approves it.",
  },
  {
    problem: "Paid by hand",
    before: "Every payout needs someone to trust, chase and sign off, milestone after milestone.",
    termul: "Terms are fixed on chain when the grant is created. Anyone can submit a claim, and it pays only the recipient.",
  },
  {
    problem: "Missed deadlines",
    before: "Unused money sits with the recipient, and getting it back takes a conversation.",
    termul: "When a deadline passes without approval, the funder takes that milestone back.",
  },
];

export function Why() {
  return (
    <Section
      title="Paying a grant up front is a bet"
      lead="Most grants are paid up front or by hand. Termul writes the terms into a validator instead, so each milestone pays out only when its conditions hold."
    >
      <div className="hidden grid-cols-[minmax(0,10rem)_1fr_1fr] gap-8 border-b border-hairline pb-3 text-sm text-subtle md:grid">
        <span />
        <span>Today</span>
        <span>With Termul</span>
      </div>
      <ul className="divide-y divide-hairline">
        {ROWS.map((row, i) => (
          <li key={row.problem}>
            <Reveal delay={i * 0.05} className="grid gap-3 py-6 md:grid-cols-[minmax(0,10rem)_1fr_1fr] md:gap-8">
              <h3 className="font-medium">{row.problem}</h3>
              <p className="leading-6 text-muted-foreground">
                <span className="sr-only">Today: </span>
                {row.before}
              </p>
              <p className="leading-6">
                <span className="text-subtle md:sr-only">With Termul: </span>
                {row.termul}
              </p>
            </Reveal>
          </li>
        ))}
      </ul>
    </Section>
  );
}
