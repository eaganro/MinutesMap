import { createContext, useContext, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import './CardSection.scss';

const ControlsSlotContext = createContext(null);

/** Puts what is inside it at the right of the heading row of the CardSection around it. */
export function SectionControls({ children }) {
  const slot = useContext(ControlsSlotContext);
  return slot && createPortal(children, slot);
}

/**
 * A card's content under a heading row: a title and a short note, or `lead` in their place,
 * and controls on the right. A chart inside adds its own controls to the row
 * (SectionControls), and `legend` is the key to it.
 */
export default function CardSection({
  title,
  note,
  lead = null,
  controls = null,
  legend = null,
  children,
  ...rest
}) {
  const titleId = useId();
  const [slot, setSlot] = useState(null);
  return (
    <section aria-labelledby={title ? titleId : undefined} {...rest}>
      <div className={`cardHead${lead ? ' hasLead' : ''}`}>
        {lead || <h2 id={titleId}>{title}</h2>}
        {note && <p className="cardHeadNote">{note}</p>}
        {controls && <div className="cardHeadControls">{controls}</div>}
        <div className="cardHeadControls isFromContent" ref={setSlot} />
        {legend && <div className="cardHeadLegend">{legend}</div>}
      </div>
      <ControlsSlotContext.Provider value={slot}>{children}</ControlsSlotContext.Provider>
    </section>
  );
}
