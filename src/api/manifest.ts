export const FOR_YOU_CATALOG_ID = "hal-for-you";

export const manifest = {
  id: "dev.matheuspinheiro.hal",
  version: "0.1.0",
  name: "HAL",
  description: "Personal movie curation based on your history.",
  resources: ["catalog"],
  types: ["movie"],
  idPrefixes: ["tt"],
  catalogs: [
    {
      type: "movie",
      id: FOR_YOU_CATALOG_ID,
      name: "For you",
      extra: [{ name: "skip" }],
    },
  ],
};
