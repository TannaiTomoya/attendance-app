import { hydrateRoot } from "react-dom/client";
import AttendanceExperience from "../app/AttendanceExperience";
import "../app/globals.css";

hydrateRoot(document.getElementById("app")!, <AttendanceExperience />);
