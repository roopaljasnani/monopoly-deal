import { useNavigate } from "react-router-dom";
import { Card } from "../components/Card/Card";
import { uniqueCards } from "../components/ui/samples";
import { ALL_COLORS, PROPERTY_GROUPS } from "../game/cards/propertyGroups";
import { PLAYABLE_DECK_SIZE } from "../game/cards/cardDefinitions";

export function RulesScreen() {
  const navigate = useNavigate();
  const cards = uniqueCards();
  return (
    <main className="screen felt">
      <div className="screen-inner">
        <header className="screen-head">
          <button className="btn ghost small" onClick={() => navigate(-1)}>
            ← Back
          </button>
          <h1>Game Rules</h1>
        </header>
        <section className="panel prose">
          <h2>Goal</h2>
          <p>
            Be the first player to have <b>three complete property sets of different colours</b> on the table.
          </p>
          <h2>Your turn</h2>
          <ol>
            <li>Draw 2 cards (5 if you started with an empty hand).</li>
            <li>
              Play up to 3 cards: bank them, place properties, or play actions. Moving a Wild between sets is free and
              doesn't use a play. A House or Hotel stays on its set unless that set is broken up.
            </li>
            <li>
              End your turn. If you hold more than 7 cards, discard down to 7. If you run out of cards, you draw 5 at
              the start of your next turn instead of 2.
            </li>
          </ol>
          <h2>Banking &amp; payments</h2>
          <p>
            Money and action cards can be banked at face value; once banked, an action card is just money. A House or
            Hotel you can't place can be banked too. Properties can never be banked. Debts are paid from your bank and
            properties – never your hand – and no change is given. If you can't cover a debt you hand over everything
            you have.
          </p>
          <h2>Wild cards</h2>
          <p>
            A two-colour Wild can be played on its own as a fresh set in either of its colours, and moved between sets
            for free. The Multicolour Wild is the exception: it can't sit on its own, so it goes on a set that already
            has another card. If those cards are stolen or paid away, it moves to another set by itself. Only a player
            with nothing else on the table can leave it alone.
          </p>
          <h2>Action cards</h2>
          <ul>
            <li>
              <b>Sly Deal</b> – steal one property. You may not take a property that's part of a complete set.
            </li>
            <li>
              <b>Forced Deal</b> – swap one of your properties with another player's. You may not take a property that's
              part of a complete set.
            </li>
            <li>
              <b>Deal Breaker</b> – steal a complete set, buildings included.
            </li>
            <li>
              <b>Debt Collector</b> – one player pays you M5. <b>It's Your Birthday</b> – every player pays you M2.
            </li>
            <li>
              <b>Rent</b> – every player pays rent for one of the colours on the card. Any-colour Rent charges one
              player. <b>Double the Rent</b> doubles it (play up to two).
            </li>
            <li>
              <b>Just Say No</b> – cancel any action played against you. If the other player has a Just Say No too, they
              can cancel yours. It doesn't use one of your plays.
            </li>
            <li>
              <b>House</b> (+M3) and <b>Hotel</b> (+M4) – only on complete sets (not Railroads or Utilities); a Hotel
              needs a House.
            </li>
            <li>
              <b>Pass Go</b> – draw 2 extra cards.
            </li>
          </ul>
        </section>
        <section className="panel prose">
          <h2>Property sets &amp; rent</h2>
          <div className="table-wrap">
            <table className="rent-table">
              <thead>
                <tr>
                  <th>Colour</th>
                  <th>Set size</th>
                  <th>Rent by cards owned</th>
                </tr>
              </thead>
              <tbody>
                {ALL_COLORS.map((c) => (
                  <tr key={c}>
                    <td>
                      <span className="swatch" style={{ background: PROPERTY_GROUPS[c].hex }} />{" "}
                      {PROPERTY_GROUPS[c].label}
                    </td>
                    <td>{PROPERTY_GROUPS[c].setSize}</td>
                    <td>{PROPERTY_GROUPS[c].rent.map((r) => `M${r}`).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel prose">
          <h2>Every card in the deck ({PLAYABLE_DECK_SIZE} playable cards)</h2>
          <div className="gallery">
            {cards.map(({ card, count }) => (
              <figure key={card.definitionId} className="gallery-item">
                <Card card={card} width="100%" />
                <figcaption>×{count}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
