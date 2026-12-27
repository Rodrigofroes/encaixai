export const DEPENDENCIES = ["postgres", "rabbitmq", "embeddings", "9router"] as const;
export type Dependency = (typeof DEPENDENCIES)[number];

export type HealthReport = Record<Dependency, "ok" | "erro">;
