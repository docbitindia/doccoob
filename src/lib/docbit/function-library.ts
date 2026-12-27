export type FunctionCategory = "Math" | "Statistics" | "Text" | "Dates" | "Conditions" | "Data";

export type FormulaFunction = {
  name: string;
  category: FunctionCategory;
  syntax: string;
  description: string;
  example: string;
};

export const FORMULA_FUNCTIONS: FormulaFunction[] = [
  { name: "ABS", category: "Math", syntax: "ABS(number)", description: "Returns the absolute value.", example: "ABS([Profit])" },
  { name: "ROUND", category: "Math", syntax: "ROUND(number, digits)", description: "Rounds to a chosen number of decimal places.", example: "ROUND([Price], 2)" },
  { name: "MIN", category: "Math", syntax: "MIN(value, ...)", description: "Returns the smallest supplied value.", example: "MIN([Q1], [Q2], [Q3])" },
  { name: "MAX", category: "Math", syntax: "MAX(value, ...)", description: "Returns the largest supplied value.", example: "MAX([Q1], [Q2], [Q3])" },
  { name: "SUM", category: "Statistics", syntax: "SUM(value, ...)", description: "Adds supplied values on the current record.", example: "SUM([Jan], [Feb], [Mar])" },
  { name: "AVERAGE", category: "Statistics", syntax: "AVERAGE(value, ...)", description: "Averages supplied values on the current record.", example: "AVERAGE([Test 1], [Test 2])" },
  { name: "COUNT", category: "Statistics", syntax: "COUNT(value, ...)", description: "Counts numeric values supplied to the function.", example: "COUNT([Score], [Bonus])" },
  { name: "COUNTA", category: "Statistics", syntax: "COUNTA(value, ...)", description: "Counts supplied values that are not blank.", example: "COUNTA([Name], [Email])" },
  { name: "LEN", category: "Text", syntax: "LEN(text)", description: "Returns the number of characters.", example: "LEN([Description])" },
  { name: "LOWER", category: "Text", syntax: "LOWER(text)", description: "Converts text to lowercase.", example: "LOWER([Email])" },
  { name: "UPPER", category: "Text", syntax: "UPPER(text)", description: "Converts text to uppercase.", example: "UPPER([Code])" },
  { name: "TRIM", category: "Text", syntax: "TRIM(text)", description: "Trims and normalizes whitespace.", example: "TRIM([Customer])" },
  { name: "CONCAT", category: "Text", syntax: "CONCAT(value, ...)", description: "Joins text and values together.", example: 'CONCAT([First name], " ", [Last name])' },
  { name: "YEAR", category: "Dates", syntax: "YEAR(date)", description: "Extracts the UTC year from a date value.", example: "YEAR([Order date])" },
  { name: "MONTH", category: "Dates", syntax: "MONTH(date)", description: "Extracts the UTC month number (1–12).", example: "MONTH([Order date])" },
  { name: "DAY", category: "Dates", syntax: "DAY(date)", description: "Extracts the UTC day of month.", example: "DAY([Order date])" },
  { name: "DAYS_BETWEEN", category: "Dates", syntax: "DAYS_BETWEEN(start, end)", description: "Returns calendar days from start to end.", example: "DAYS_BETWEEN([Start date], [End date])" },
  { name: "IF", category: "Conditions", syntax: "IF(condition, value_if_true, value_if_false)", description: "Returns one of two values based on a condition.", example: 'IF([Amount] > 1000, "High", "Normal")' },
  { name: "AND", category: "Conditions", syntax: "AND(condition, condition, ...)", description: "True when every condition is true.", example: "AND([Amount] > 0, [Status] = \"Paid\")" },
  { name: "OR", category: "Conditions", syntax: "OR(condition, condition, ...)", description: "True when at least one condition is true.", example: "OR([Region] = \"North\", [Region] = \"South\")" },
  { name: "NOT", category: "Conditions", syntax: "NOT(condition)", description: "Reverses a true/false result.", example: "NOT([Status] = \"Closed\")" },
  { name: "ISBLANK", category: "Data", syntax: "ISBLANK(value)", description: "Checks whether a value is empty.", example: "ISBLANK([Email])" },
];

export const FUNCTION_CATEGORIES: FunctionCategory[] = ["Math", "Statistics", "Text", "Dates", "Conditions", "Data"];
