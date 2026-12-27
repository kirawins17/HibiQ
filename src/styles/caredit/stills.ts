/**
 * The photos behind Still. All from Wikimedia Commons under free licences, cropped and scaled; number
 * plates and small lettering are blurred. docs/credits.md carries the same list.
 */
export interface StillPhoto {
  id: string
  car: string
  by: string
  licence: string
  page: string
  src: string
  /** which parts are near and which far (tools/still-depth.py) */
  depth: string
}
const S = (id: string, car: string, by: string, licence: string, file: string): StillPhoto => ({
  id, car, by, licence, page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file).replace(/%28/g, '(').replace(/%29/g, ')')}`, src: `${import.meta.env.BASE_URL}stills/${id}.webp`, depth: `${import.meta.env.BASE_URL}stills/depth/${id}.webp`,
})
export const STILLS: StillPhoto[] = [
  S('ruf', 'RUF RTR', 'The Car Spy', 'CC BY 2.0', 'Ruf_RTR_Widebody_Rolling.jpg'),
  S('gtr35', 'Nissan GT-R R35, Silhouette kit', '765よっちゃん765', 'CC BY 4.0', 'LB-Silhouette_WORKS_GT_35GT-RR.jpg'),
  S('rx7-front', 'Mazda RX-7, VeilSide', 'Tommy Wong', 'CC BY 2.0', 'VeilsideFortuneRX7front.jpg'),
  S('rx7-rear', 'Mazda RX-7, VeilSide', 'Tommy Wong', 'CC BY 2.0', 'VeilsideFortuneRX7Rear.jpg'),
  S('rx7-orange', 'Mazda RX-7, VeilSide', 'Pfc. Seu Chan', 'Public domain', 'Cars_on_display_at_the_Car_and_Bike_show_(8964140).jpg'),
  S('rx7-show', 'Mazda RX-7, VeilSide', 'Charles', 'CC0', 'Mazda_RX-7_VeilSide_Fortune_widebody_kit_(1998)_(55210662967).jpg'),
  S('r34', 'Nissan Skyline GT-R R34', 'David Kernan', 'CC BY 4.0', 'Rearview_of_a_Nissan_Skyline_in_Tokyo.jpg'),
  S('s2000', 'Honda S2000', 'Retired electrician', 'CC0', 'Moscow,_blue_Honda_S2000_(AP1)_with_big_wheel_camber,_June_2025_01.jpg'),
  S('lw-aventador-grey', 'Lamborghini Aventador, Liberty Walk kit', 'crash71100', 'CC0', 'Lamborghini_Avantador_Liberty_Walk_-_54151718643.jpg'),
  S('lw-aventador-square', 'Lamborghini Aventador, Liberty Walk kit', 'crash71100', 'CC0', 'Lamborghini_Avantador_Liberty_Walk.jpg'),
  S('lw-458-red', 'Ferrari 458 Spider, Liberty Walk kit', 'Calreyn88', 'CC BY-SA 4.0', 'Ferrari_458_Spider_Liberty_Walk.jpg'),
  S('lw-458-white', 'Ferrari 458 Spider, widebody', 'Axion23', 'CC BY 2.0', 'Widebody_Ferrari_458_Italia_Spider_(16377246215).jpg'),
  S('lw-r8', 'Audi R8, Liberty Walk kit', 'Alexandre Prevot', 'CC BY-SA 4.0', 'Audi_R8_Liberty_Walk_Widebody_(54926866952).jpg'),
  S('lw-aventador-sv', 'Lamborghini Aventador SV, Liberty Walk kit', 'MrWalkr', 'CC BY-SA 4.0', 'Lamborghini_Aventador_modified_by_Liberty_Walk_Performance.jpg'),
  S('lb-r35-red', 'Nissan GT-R R35, LB Silhouette kit', 'Xnatedawgx', 'CC BY-SA 4.0', 'Nissan_GT-R_(R35)_LB-Silhouette_Works_GT_Liberty_Walk,_Coffee_&_Cars_–_Littleton_2016-07-04.jpg'),
  S('rb-gt86-dust', 'Toyota GT86, Rocket Bunny kit', 'Shadman Samee', 'CC BY-SA 2.0', 'Rocket_Bunny_Toyota_GT86,_Bangladesh._(39081525694).jpg'),
  S('rb-gt86-red', 'Toyota GT86, Rocket Bunny kit', 'Shadman Samee', 'CC BY-SA 2.0', 'Rocket_Bunny_Toyota_GT86,_Bangladesh._(33319616146).jpg'),
  S('rb-gt86-blue', 'Toyota GT86, Rocket Bunny kit', 'Shadman Samee', 'CC BY-SA 2.0', 'Rocket_Bunny_kitted_Toyota_GT86,_Bangladesh._(38362786782).jpg'),
  S('rb-s14-bn', 'Nissan Silvia S14, Rocket Bunny Boss kit', 'Thomas Vogt', 'CC BY 2.0', 'Nissan_Silvia_S14_with_Rocket_Bunny_Boss_Aero_Kit_(53422753557).jpg'),
]
