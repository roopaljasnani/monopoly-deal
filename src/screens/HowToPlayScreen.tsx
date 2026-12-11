import { useNavigate } from "react-router-dom";
import { Card } from "../components/Card/Card";
import { sampleCard } from "../components/ui/samples";

const STEPS = [
  { t: "1. Draw", d: "Start your turn by drawing 2 cards (5 if your hand is empty).", c: "action-pass-go" },
  {
    t: "2. Play up to 3 cards",
    d: "Bank a card as money, put a property on the table, or play an action or rent card.",
    c: "money-5",
  },
  {
    t: "3. Collect 3 sets",
    d: "Be first to own three complete property sets of different colours.",
    c: "property-dark-blue-1",
  },
  {
    t: "4. End your turn",
    d: "After three plays the turn ends on its own, unless a Wild, House or Hotel can still be moved. Run out of cards and your next turn starts by drawing 5. Keep no more than 7 cards.",
    c: "action-just-say-no",
  },
];

export function HowToPlayScreen() {
  const navigate = useNavigate();
  return (
    <main className="screen felt">
      <div className="screen-inner">
        <header className="screen-head">
          <button className="btn ghost small" onClick={() => navigate(-1)}>
            ← Back
          </button>
          <h1>How to Play</h1>
        </header>
        <div className="howto-grid">
          {STEPS.map((s) => (
            <section key={s.t} className="panel howto-step">
              <div className="howto-card">
                <Card card={sampleCard(s.c)} width="100%" />
              </div>
              <div>
                <h2>{s.t}</h2>
                <p>{s.d}</p>
              </div>
            </section>
          ))}
        </div>
        <section className="panel prose">
          <h2>Tips</h2>
          <ul>
            <li>
              Tap a card in your hand to play it. Money and plain properties go straight to the table; other cards ask
              how you want to play them. You can also drag a card onto the table.
            </li>
            <li>
              When someone targets you, you can answer with <b>Just Say No</b> – and they can say no right back.
            </li>
            <li>
              Paying a debt? You can only pay with your bank and properties – never your hand. No change is given.
            </li>
            <li>
              Want to play with friends on their own phones or laptops? Choose <b>Play with Friends Online</b> and share
              the room code.
            </li>
            <li>
              Wild cards, Houses and Hotels can be moved between sets on your turn, for free. A Hotel has to be paid
              before the House under it.
            </li>
            <li>
              A <b>House</b> needs a complete set; a <b>Hotel</b> needs a House on it.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
