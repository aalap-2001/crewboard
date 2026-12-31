/**
 * One calendar picture per festival, keyed by the same look id the banner uses (themes.ts), so the icon in the
 * calendar and the animation on the banner can never disagree.
 */
export const THEME_EMOJI: Record<string, string> = {
  // harvest and new year
  sankranti: "\u{1FA81}", pongal: "\u{1FAD5}", bhogi: "\u{1F525}", kanuma: "\u{1F404}", uttarayan: "\u{1FA81}", lohri: "\u{1F525}",
  basant_panchami: "\u{1F33C}", vasant_panchami: "\u{1F33C}", shivaratri: "\u{1F531}", holi: "\u{1F3A8}", rang_panchami: "\u{1F308}",
  ugadi: "\u{1F96D}", gudi_padwa: "\u{1F6A9}", cheti_chand: "\u{1FA94}", rama_navami: "\u{1F3F9}", hanuman_jayanti: "\u{1F412}",
  akshaya_tritiya: "\u{1FA99}", narasimha_jayanti: "\u{1F981}", vat_savitri: "\u{1F333}", guru_purnima: "\u{1F64F}",
  nag_panchami: "\u{1F40D}", raksha_bandhan: "\u{1F9F5}", janmashtami: "\u{1F99A}", dahi_handi: "\u{1F3FA}",
  ganesh_chaturthi: "\u{1F418}", ganesh_visarjan: "\u{1F418}", rishi_panchami: "\u{1F33F}", onam: "\u{1F338}", vishu: "\u{1F33B}",
  varalakshmi: "\u{1FAB7}", teej: "\u{1F49A}", hartalika_teej: "\u{1F33A}", radha_ashtami: "\u{1F99A}", durga_puja: "\u{1FAB7}",
  navratri: "\u{1F483}", saraswati_puja: "\u{1F4DA}", ayudha_puja: "\u{1F6E0}\uFE0F", vijayadashami: "\u{1F3F9}",
  mysuru_dasara: "\u{1F3F0}", bathukamma: "\u{1F490}", bonalu: "\u{1F3FA}", karwa_chauth: "\u{1F319}", ahoi_ashtami: "\u2B50",
  dhanteras: "\u{1FA99}", naraka_chaturdashi: "\u{1FA94}", diwali: "\u{1FA94}", lakshmi_puja: "\u{1FAB7}",
  govardhan_puja: "\u{1F3D4}\uFE0F", bhai_dooj: "\u{1F46B}", chhath: "\u2600\uFE0F", kartika_purnima: "\u{1FA94}",
  tulsi_vivah: "\u{1F331}", dev_deepawali: "\u{1FA94}", karthigai_deepam: "\u{1FA94}", karthika_masam: "\u{1FA94}",
  vaikunta_ekadashi: "\u{1F6D5}", mokshada_ekadashi: "\u{1F64F}", datta_jayanti: "\u{1F549}\uFE0F", sabarimala: "\u{1F6D5}",
  margazhi: "\u{1F33A}", arudra_darshan: "\u{1F483}", thai_poosam: "\u{1F531}", magha_purnima: "\u{1F315}",
  // regional
  tamil_puthandu: "\u{1F31E}", aadi_perukku: "\u{1F30A}", chithirai_thiruvizha: "\u{1F38A}", panguni_uthiram: "\u{1F338}",
  thrissur_pooram: "\u{1F418}", attukal_pongala: "\u{1F3FA}", kannada_rajyotsava: "\u{1F389}", karaga: "\u{1F3F5}\uFE0F",
  narali_purnima: "\u{1F965}", ashadhi_ekadashi: "\u{1F6D5}", kojagiri_purnima: "\u{1F315}", bestu_varas: "\u{1F389}",
  kali_puja: "\u{1FA94}", rath_yatra: "\u{1F6DE}", nuakhai: "\u{1F33E}", ambubachi: "\u{1F33A}", manasa_puja: "\u{1F40D}", bihu: "\u{1F33E}",
  // US
  good_friday: "\u271D\uFE0F", halloween: "\u{1F383}", thanksgiving: "\u{1F983}", christmas: "\u{1F384}",
  // people and the general look
  republic_day: "\u{1F1EE}\u{1F1F3}", labour_day: "\u{1F6E0}\uFE0F",
  new_year: "\u{1F386}",
  birthday: "\u{1F382}", festive: "\u{1F389}",
};
