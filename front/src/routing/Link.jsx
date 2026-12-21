import { isPlainClick, navigate } from './router';

/** A link to another page of the app. Without an `href` it is just its text. */
export default function Link({ href, onClick, children, ...rest }) {
  if (!href) return children;
  const handleClick = (event) => {
    onClick?.(event);
    if (!isPlainClick(event)) return;
    event.preventDefault();
    navigate(href);
  };
  return (
    <a {...rest} href={href} onClick={handleClick}>
      {children}
    </a>
  );
}
