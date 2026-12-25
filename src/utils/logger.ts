type LogLevel = 'info' | 'warn' | 'error';

export class Logger {
  private readonly scope: string;

  public constructor(scope: string) {
    this.scope = scope;
  }

  public info(message: string, meta?: unknown): void {
    this.write('info', message, meta);
  }

  public warn(message: string, meta?: unknown): void {
    this.write('warn', message, meta);
  }

  public error(message: string, meta?: unknown): void {
    this.write('error', message, meta);
  }

  private write(level: LogLevel, message: string, meta?: unknown): void {
    const prefix = `[journeyMap:${this.scope}]`;
    if (meta !== undefined) {
      console[level](`${prefix} ${message}`, meta);
    } else {
      console[level](`${prefix} ${message}`);
    }
  }
}
