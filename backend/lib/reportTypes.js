const REPORT_TYPES = {
  unspecified: {
    label: "Unspecified report",
    instruction: "The report type was not selected. Identify it only if the supplied content makes it clear; otherwise state that the type is unclear.",
  },
  blood: {
    label: "Blood report",
    instruction: "For blood tests, preserve each readable result, unit, and printed reference range. Explain only patterns supported by the report; a single abnormal value does not establish a disease.",
  },
  xray: {
    label: "X-ray report",
    instruction: "For X-rays, describe only visible or explicitly reported findings. Do not claim that an image rules out disease or injury when the view or image quality is limited.",
  },
  ct: {
    label: "CT scan report",
    instruction: "For CT reports, explain only findings in the supplied report or visible attached image. Do not infer findings from body region or scan type alone.",
  },
  mri: {
    label: "MRI report",
    instruction: "For MRI reports, explain only findings in the supplied report or visible attached image. Consider that results depend on the body area and sequences performed.",
  },
  ultrasound: {
    label: "Ultrasound report",
    instruction: "For ultrasound reports, explain only findings in the supplied report or visible attached image. Do not assume that unvisualized organs or structures are normal.",
  },
  urine: {
    label: "Urine test report",
    instruction: "For urine tests, preserve readable values, units, and reference ranges. Explain patterns cautiously; urine findings alone may not establish infection or kidney disease.",
  },
  ecg: {
    label: "ECG report",
    instruction: "For ECGs, explain only the recorded measurements or printed interpretation. An ECG is a short recording and cannot rule out every intermittent heart problem.",
  },
};

function isReportType(value) {
  return typeof value === "string" && Object.hasOwn(REPORT_TYPES, value);
}

module.exports = { REPORT_TYPES, isReportType };
