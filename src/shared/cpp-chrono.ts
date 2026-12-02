import examples from "./cpp-chrono-examples.json";
import {cppLibraryRules} from "./cpp-library-rules";

export const {matchesMessage:hasChronoMessage,sampleAt:chronoSample,urls:chronoUrls} = cppLibraryRules(examples);
