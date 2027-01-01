export interface TestBroker {
  port: number;
  loss: number;
  seen: string[];
  ready: Promise<unknown>;
  stats: { messages: number; bytes: number; biggest: number };
  stop(): Promise<unknown>;
}
export function startBroker(port?: number, opts?: { loss?: number }): TestBroker;
