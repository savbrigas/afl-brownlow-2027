import { classifyUsername } from "../../lib/usernameModeration";

export function ArcadeChallengeBanner({ challenge, gameName, myScore, onPlay, onDismiss }) {
  if (!challenge?.beat) return null;
  const from = classifyUsername(challenge.from) === "clean" ? challenge.from : "A mate";
  const played = myScore != null;
  let msg = `${from} scored ${challenge.beat} in ${gameName}. Can you beat it?`;
  let tone = "";
  if (played) {
    if (myScore > challenge.beat) { msg = `You beat ${from}! ${myScore} vs ${challenge.beat} in ${gameName} 🏆`; tone = "is-win"; }
    else if (myScore === challenge.beat) { msg = `Dead heat with ${from}: ${myScore} each in ${gameName} 🤝`; tone = "is-tie"; }
    else { msg = `${from} wins this one: ${challenge.beat} vs your ${myScore} in ${gameName}. Rematch tomorrow!`; tone = "is-loss"; }
  }
  return (
    <div className={`arc-challenge ${tone}`} role="status">
      <span className="arc-challenge-ico" aria-hidden="true">🥊</span>
      <span className="arc-challenge-msg">{msg}</span>
      {!played && onPlay && (
        <button type="button" className="btn btn-p btn-sm" onClick={onPlay}>Play</button>
      )}
      <button type="button" className="arc-challenge-x" onClick={onDismiss} aria-label="Dismiss">&times;</button>
    </div>
  );
}
