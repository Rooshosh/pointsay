export default function Button({ children, plain, ...rest }) {
  return (
    <button type="button" className={plain ? 'button plain' : 'button'} {...rest}>
      {children}
    </button>
  );
}
