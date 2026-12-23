// A machine's name in the middle of a sentence: "the feed pump". Names in other
// languages keep their capital, a German "Rohwasserpumpe" is written like that.
const ENGLISH = /\b(pump|tank|drum|filter|heater|cooler|chiller|reboiler|boiler|condenser|exchanger|compressor|blower|fan|column|tower|reactor|vessel|separator|receiver|centrifuge|dryer|valve|treatment|transformer|rectifier|electroly[sz]er|stack|racks?|servers?|hall|bullets?|storage|machine|unit|unknown|steam|water|air|gas|oil|bioreactor|standby|skid|buffer|media|product|feed|supply|relief|return|circulation|cooling|heating|harvest|structure|flow|power)s?\b/i;
export const low = (name) => (/^[A-Z][a-z]/.test(name) && ENGLISH.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
