import type { GroceryCategory } from "./types";

/**
 * Processed, cured, seasoned, or prepared products that must NEVER be merged
 * into a raw animal-cut group (e.g., "Chicken Meatballs" and "Chicken Sausage"
 * stay distinct from "Chicken").
 */
const PROCESSED_OR_PREPARED_RE =
  /\b(?:meatball|meatballs|sausage|sausages|link|links|bratwurst|kielbasa|chorizo|hot\s*dog|frank|franks|salami|pepperoni|prosciutto|bologna|pastrami|jerky|bacon|ham|nugget|nuggets|tender|tenders|patty|patties|burger|burgers|slider|sliders|dumpling|dumplings|gyoza|wonton|ravioli|soup|broth|stock|bouillon|salad|sandwich|wrap|burrito|taco|taquito|pot\s*pie|pie|pizza|curry|tikka|butter\s+chicken|orange\s+chicken|teriyaki|katsu|tamale|empanada|dip|spread|pate|deli|sliced|lunch\s*meat|cold\s*cut|rotisserie|smoked|lox|canned|tempura|scampi|sushi|roll|fried|breaded|crispy|popcorn|buffalo|bbq|barbecue|marinated|teriyaki|noodle|ramen|chow\s*mein|stir\s*fry|bowl|entree|meal)\b/i;

const ANIMAL_CUT_RULES: Array<{
  key: string;
  displayName: string;
  pattern: RegExp;
}> = [
  {
    key: "animal:chicken",
    displayName: "Chicken",
    pattern:
      /\bchicken\b(?:\s+(?:breast|breasts|thigh|thighs|wing|wings|drumstick|drumsticks|leg|legs|quarter|quarters|tenderloin|tenderloins|cutlet|cutlets|filet|fillet|fillets|whole|ground|half|back|neck|gizzard|liver|boneless|skinless|organic|free[-\s]*range|pasture[-\s]*raised|air[-\s]*chilled|pack))?|\b(?:breast|thigh|wing|drumstick|ground|whole)\b.*\bchicken\b/i,
  },
  {
    key: "animal:beef",
    displayName: "Beef",
    pattern:
      /\b(?:beef|ribeye|rib\s+eye|new\s+york\s+strip|ny\s+strip|strip\s+steak|sirloin|filet\s+mignon|porterhouse|t[-\s]?bone|tomahawk|flank\s+steak|skirt\s+steak|flat\s+iron|hanger\s+steak|tri[-\s]?tip|brisket|chuck\s+roast|short\s+ribs?|oxtail|picanha|stew\s+meat|ground\s+beef|steak)\b/i,
  },
  {
    key: "animal:pork",
    displayName: "Pork",
    pattern:
      /\b(?:pork|baby\s+back\s+ribs?|spare\s+ribs?|st\.?\s*louis\s+ribs?|pork\s+chop|pork\s+chops|pork\s+loin|pork\s+tenderloin|pork\s+belly|pork\s+shoulder|pork\s+butt|ground\s+pork)\b/i,
  },
  {
    key: "animal:turkey",
    displayName: "Turkey",
    pattern:
      /\bturkey\b(?:\s+(?:breast|breasts|thigh|thighs|wing|wings|drumstick|drumsticks|leg|legs|tenderloin|cutlet|cutlets|whole|ground|boneless|skinless))?|\b(?:ground|whole|breast|thigh)\b.*\bturkey\b/i,
  },
  {
    key: "animal:lamb",
    displayName: "Lamb",
    pattern:
      /\blamb\b(?:\s+(?:chop|chops|rack|leg|shoulder|shank|shanks|loin|ground|stew|ribs?))?|\b(?:ground|rack\s+of|leg\s+of)\b.*\blamb\b/i,
  },
  {
    key: "animal:salmon",
    displayName: "Salmon",
    pattern: /\bsalmon\b/i,
  },
  {
    key: "animal:shrimp",
    displayName: "Shrimp",
    pattern: /\b(?:shrimp|prawns?)\b/i,
  },
];

const NON_RAW_CATEGORIES = new Set<GroceryCategory>([
  "prepared_deli",
  "pantry",
  "snacks",
  "beverages",
  "bakery_grains",
  "household",
]);

function stripPackSizeSuffix(name: string): string {
  return name
    .replace(/\s*\(\s*\d+(?:\.\d+)?\s*(?:ct|pk|pack|lb|lbs|oz|g|kg|ml|l|gal|qt|pt|ea|roll|rolls)?\s*\)\s*$/i, "")
    .replace(/\s+\d+(?:\.\d+)?\s*(?:ct|pk|pack|lb|lbs|oz|fl\s*oz|gal)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface GroupedItemIdentity {
  groupKey: string;
  displayName: string;
  isAnimalCutGroup: boolean;
}

/**
 * Resolves a grocery line item into its Top Purchased Items grouping key and display label.
 * - Groups raw cuts from the same animal (e.g., "Organic Chicken Breast" + "Chicken Thighs" -> "Chicken")
 * - Never groups processed/prepared products (e.g., "Chicken Meatballs", "Chicken Sausage",
 *   "Mandarin Orange Chicken", "Deli Sliced Turkey", "Smoked Atlantic Salmon" stay separate)
 * - Normalizes minor pack-size suffixes (e.g., "(6ct)" vs "(4ct)") for identical staples
 */
export function resolveTopItemGroup(
  itemName: string,
  category: GroceryCategory
): GroupedItemIdentity {
  const cleaned = itemName.trim().replace(/\s+/g, " ");
  const withoutPack = stripPackSizeSuffix(cleaned) || cleaned;

  const canGroupAsRawCut =
    !NON_RAW_CATEGORIES.has(category) &&
    !PROCESSED_OR_PREPARED_RE.test(withoutPack);

  if (canGroupAsRawCut) {
    for (const rule of ANIMAL_CUT_RULES) {
      if (rule.pattern.test(withoutPack)) {
        // Avoid accidentally catching non-meat items unless in meat_seafood or explicitly matching animal name
        if (category === "meat_seafood" || rule.key !== "animal:beef" || /\b(?:beef|steak|ribeye|sirloin|brisket|tri[-\s]?tip|filet\s+mignon|porterhouse|t[-\s]?bone|short\s+rib|oxtail|ny\s+strip|new\s+york\s+strip)\b/i.test(withoutPack)) {
          return {
            groupKey: rule.key,
            displayName: rule.displayName,
            isAnimalCutGroup: true,
          };
        }
      }
    }
  }

  const normalizedKey = withoutPack
    .replace(/[^a-zA-Z0-9\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return {
    groupKey: normalizedKey || cleaned.toLowerCase(),
    displayName: withoutPack,
    isAnimalCutGroup: false,
  };
}
