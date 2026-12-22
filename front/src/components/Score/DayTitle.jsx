import { formatPickerDate } from '../../domain/game-selection/teamSchedule';
import './Score.scss';

/** The score line's place when a day's top performances are picked instead of a game. */
export default function DayTitle({ date }) {
  return (
    <div className="scoreElement dayTitle" role="region" aria-label="Page title">
      <h2>Top performances</h2>
      <span>{date ? formatPickerDate(date) : ''}</span>
    </div>
  );
}
