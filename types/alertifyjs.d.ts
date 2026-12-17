declare module "alertifyjs" {
  type AlertifyCallback = () => void;

  const alertify: {
    success(message: string): void;
    error(message: string): void;
    message(message: string): void;
    warning(message: string): void;
    confirm(message: string, onConfirm: AlertifyCallback, onCancel?: AlertifyCallback): void;
  };

  export default alertify;
}
