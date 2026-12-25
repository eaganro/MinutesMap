import UnfoldLess from '@mui/icons-material/esm/UnfoldLess';
import UnfoldMore from '@mui/icons-material/esm/UnfoldMore';
import './Controls.scss';

/** The button under a list that shows the rest of it, or folds it again. */
export default function ShowMoreButton({ isExpanded = false, onClick, children }) {
  const Icon = isExpanded ? UnfoldLess : UnfoldMore;
  return (
    <button type="button" className="showMoreButton" aria-expanded={isExpanded} onClick={onClick}>
      <Icon fontSize="small" />
      {children}
    </button>
  );
}
