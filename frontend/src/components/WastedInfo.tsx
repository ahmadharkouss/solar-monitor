// Plain-language explainer of the wasted-solar estimate, folded by default.
import { InfoIcon } from './Icons'

export function WastedInfo() {
  return (
    <details className="explain">
      <summary><InfoIcon /> How is wasted solar worked out?</summary>
      <div className="explain-body">
        <p>
          <b>It is an estimate, not energy that was made and thrown away.</b> Panels only produce what the inverter
          takes from them. When the battery is full and the house needs little, the inverter turns the panels down:
          the sun could give 3,000 W but the panels make only the 600 W the house is using. The difference is never made.
        </p>
        <ol>
          <li><b>Find when the panels were held back:</b> battery at 98 % or more and not charging (under 100 W in).</li>
          <li><b>Find what they usually make</b> at that half hour of the day: the median over the last 7 days, using
            only times when nothing held them back.</li>
          <li><b>Subtract:</b> usual minus what they made, e.g. 2,800 W − 600 W = 2,200 W missed for those 5 minutes.</li>
          <li><b>Add it up</b> over all the held-back time of the day.</li>
        </ol>
        <p>
          It can be too high on a cloudy day (the "usual" assumes usual sun), and it gets better as more days are
          recorded. <b>Tip:</b> when the battery is full around midday, run heavy appliances (water heater, washing
          machine, iron) to use that free sun instead of losing it.
        </p>
      </div>
    </details>
  )
}
