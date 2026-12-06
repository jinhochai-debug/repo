import { addWeeks, todayInSeoul, weeksOfMonth, weekStartOf } from "./domain/weeks";

export function boardRange(search: { view?: string; month?: string }) {
  const today = todayInSeoul();
  if (search.view === "month") {
    const [yearText, monthText] = (search.month ?? today.slice(0, 7)).split("-");
    const year = Number(yearText);
    const month = Number(monthText);
    return { weeks: weeksOfMonth(year, month), label: `${year}년 ${month}월`, year, month };
  }
  const start = weekStartOf(today);
  return {
    weeks: Array.from({ length: 8 }, (_, index) => addWeeks(start, index)),
    label: "이번 주부터 8주",
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)),
  };
}
