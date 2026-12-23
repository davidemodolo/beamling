/** Scripted examples for the home. Every claim must be on the page its number points to. */
export interface Demo {
  question: string;
  chip: string;
  searches: string[];
  /** Domain and page title. */
  sources: [string, string][];
  answer: string;
}

export const DEMOS: Demo[] = [
  {
    question: "Heat pump or gas boiler for an old house?",
    chip: "Heat pump or boiler?",
    searches: ["running costs", "old houses", "installation"],
    sources: [["iea.org", "The Future of Heat Pumps"], ["en.wikipedia.org", "Air source heat pump"], ["en.wikipedia.org", "Heat pump"]],
    answer:
      "A heat pump delivers more heat than the electricity it uses [2] [3]. What you save depends on energy prices [1]. In an old house, check two things first: good insulation, and radiators that may need to be larger [2].",
  },
  {
    question: "Why is the sky blue but sunsets are red?",
    chip: "Why is the sky blue?",
    searches: ["sky colour", "sunset colour"],
    sources: [["spaceplace.nasa.gov", "Why Is the Sky Blue?"], ["metoffice.gov.uk", "Why is the sky blue?"], ["en.wikipedia.org", "Rayleigh scattering"]],
    answer:
      "Air scatters blue light more than red, so blue reaches you from every direction [1] [3]. At sunset the light crosses more air, even more blue is scattered away and the reds get through [1] [2].",
  },
  {
    question: "Should I stop charging my phone at 80%?",
    chip: "Charge to 80%?",
    searches: ["battery wear", "charge limits"],
    sources: [["batteryuniversity.com", "How to Prolong Lithium-based Batteries"], ["support.apple.com", "About Charge Limit on iPhone"], ["en.wikipedia.org", "Lithium-ion battery"]],
    answer:
      "It helps. Lithium batteries age faster when kept full, and heat makes it worse [1] [3]. Recent iPhones can stop at 80% for you [2]. If you need the full charge for a long day, use it.",
  },
];
