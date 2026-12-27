import { TutorialStep } from '../../coach/coach';

export const RULES_HTML = `
<h4>Goal</h4><p>Beat the dealer by getting a hand total closer to 21 than theirs without going over ("busting"). You play only against the dealer, not the other players.</p>
<h4>Card values</h4><p>Cards 2–10 count their face value. Jack, Queen and King count 10. An Ace counts 1 or 11, whichever helps more. A hand with an Ace counted as 11 is called <b>soft</b> (for example, A+6 = soft 17).</p>
<h4>How a round works</h4><ol>
<li>Place your bet in the circle.</li>
<li>You get two cards face up. The dealer gets one card face up (the "upcard") and one face down (the "hole card").</li>
<li>If the dealer shows an Ace, insurance is offered (see below). If the dealer shows an Ace or a 10, they check for blackjack.</li>
<li>You act on your hand: <b>Hit</b> (take a card), <b>Stand</b> (stop), <b>Double</b> (double your bet and take exactly one card), <b>Split</b> (split a pair into two hands, each with its own bet), or <b>Surrender</b> (give up and get half your bet back; only as your first decision).</li>
<li>The dealer reveals the hole card and must hit until reaching 17 or more. At this table the dealer <b>stands on all 17s</b>, including soft 17.</li>
</ol>
<h4>Payouts</h4>
<table class="pay"><tr><td>Blackjack (Ace + 10-value card as your first two cards)</td><td>3 to 2</td></tr><tr><td>Win</td><td>1 to 1</td></tr><tr><td>Insurance</td><td>2 to 1</td></tr><tr><td>Push (tie)</td><td>Bet returned</td></tr><tr><td>Surrender</td><td>Half the bet returned</td></tr></table>
<h4>Table rules</h4><p>6 decks · Dealer stands on soft 17 · Double on any two cards · Double after split allowed · Split up to 4 hands · Split Aces get one card each · Late surrender · Limits $1,000–$500,000.</p>
<h4>House edge</h4><p>About <b>0.5%</b> if you follow basic strategy, which the coach teaches you. Playing by gut feel usually costs 2–4%.</p>`;

export const TUTORIAL: TutorialStep[] = [
  { text: '<b>Welcome to Blackjack!</b> Your goal is to finish with a total closer to 21 than the dealer, without going over 21. You play only against the dealer.' },
  { text: 'Cards 2–10 count face value, picture cards count 10, and an Ace counts 1 or 11. An Ace plus a 10-value card is a <b>Blackjack</b> and pays 3 to 2.' },
  { text: 'First, place a bet. Click the <b>$1K chip</b> (left-click adds a chip, right-click removes one). The minimum bet is $1,000.', highlight: '.chip-btn.c1000', waitFor: 'bet' },
  { text: 'Your chips are in the betting circle. Now press <b>Deal</b>.', highlight: '#bj-deal', waitFor: 'deal' },
  { text: 'You see both of your cards. The dealer shows one card and keeps one face down. The <b>dealer\'s upcard</b> is the key to every decision. The coach panel on the right shows the best move and why.' },
  { text: 'Play your hand with the action buttons. If you pick a move that basic strategy disagrees with, the coach warns you first. Finish the hand to continue.', highlight: '#bj-actions', waitFor: 'roundEnd' },
  { text: 'That\'s a full round! Winnings were paid into your stack and losses were collected by the dealer. Hover over the felt at any time to learn what each spot means, and open <b>Rules & Payouts</b> for details. Good luck!' },
];

export const SPANISH_RULES_HTML = `
<h4>What's different from Blackjack</h4><p>Spanish 21 is played with <b>Spanish decks: all the 10s are removed</b> (Jacks, Queens and Kings remain). That hurts the player, but generous rules make up for it:</p>
<ul><li><b>A player 21 always wins</b>, even against a dealer 21. A player Blackjack always wins and pays 3:2.</li>
<li><b>21 bonuses</b>: 5 cards pays 3:2, 6 cards pays 2:1, 7+ cards pays 3:1 (not on doubled hands).</li>
<li>You may <b>double on any number of cards</b>.</li><li>Late surrender is allowed. The dealer hits soft 17.</li></ul>
<h4>Everything else</h4><p>The goal is still to beat the dealer without going over 21. Card values are the same as blackjack: 2–9 face value, J/Q/K count 10, and an Ace counts 1 or 11.</p>
<h4>Strategy</h4><p>The strategy is different from regular blackjack because there are fewer 10-value cards. You hit more often, and you sometimes chase 5-card bonuses. The coach knows the differences. House edge ≈0.4–0.8% with correct strategy.</p>`;
export const SPANISH_TUTORIAL: TutorialStep[] = [
  { text: '<b>Welcome to Spanish 21!</b> It plays like blackjack, but all the 10s are removed from the deck, and you get great bonus rules in exchange.' },
  { text: 'Big perks: your 21 <b>always wins</b>, 5-card 21s pay a bonus, and you can double on any number of cards.' },
  { text: 'Click the <b>$1K chip</b> to place a bet.', highlight: '.chip-btn.c1000', waitFor: 'bet' },
  { text: 'Press <b>Deal</b>.', highlight: '#bj-deal', waitFor: 'deal' },
  { text: 'Play your hand. The coach uses Spanish 21 strategy, which is a little different from regular blackjack.', highlight: '#bj-actions', waitFor: 'roundEnd' },
  { text: 'Great! Open <b>Rules & Payouts</b> any time to review the bonuses.' },
];
