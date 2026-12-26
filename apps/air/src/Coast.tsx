import { useId } from 'react'

export function Coast() {
  const id = useId()
  return (
    <div className="coast" aria-hidden>
      <svg className="clouds" viewBox="0 0 600 300" preserveAspectRatio="none">
        <path
          opacity=".29"
          d="M600 0Q570 14 562 38Q492 29 470 91Q439 81 421 115Q390 105 352 153Q285 144 269 181Q201 180 161 213L0 238H600Z"
        />
        <path
          opacity=".46"
          d="M600 66Q529 72 534 122Q478 116 462 160Q425 144 381 190Q319 185 301 219L92 250L600 270Z"
        />
      </svg>
      <svg className="kg-quill" viewBox="0 0 180 164">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".48" />
          </linearGradient>
        </defs>
        <path
          fill={`url(#${id})`}
          d="M174 5C152 22 112 21 88 42L107 38Q83 45 70 61L84 55Q60 69 54 93L64 81Q50 100 44 120Q84 121 113 91L91 102Q127 84 139 62L117 78Q152 49 158 31L146 42Z"
        />
        <path fill="currentColor" d="M5 155Q55 117 86 83T162 18Q112 51 83 81T4 151Z" />
        <path
          stroke="currentColor"
          fill="none"
          opacity=".7"
          d="M42 121Q51 112 50 90M45 121Q62 125 75 116M49 117Q69 117 85 106M63 104Q75 87 76 73M105 65L128 53M74 94L105 78"
        />
      </svg>
      <svg className="horizon" viewBox="0 0 1200 172" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id + 'sea'} x2="0" y2="1">
            <stop stopColor="var(--sea)" />
            <stop offset="1" stopColor="var(--deep)" />
          </linearGradient>
        </defs>
        <path
          fill="var(--ridge)"
          opacity=".42"
          d="M456 86L523 81L573 82L657 70L708 71L748 65L793 68L879 52L944 63L995 55L1040 57L1150 39L1200 44V90H456Z"
        />
        <path
          fill="var(--ridge)"
          opacity=".76"
          d="M715 86L793 82L869 70L900 72L929 66L972 71L995 63L1026 64L1102 46L1147 50L1200 33V92H715Z"
        />
        <path fill={`url(#${id}sea)`} d="M0 86H1200V172H0Z" />
        <g fill="var(--edge)">
          <path d="M0 86L1200 84V87L430 88Z" />
          <path
            opacity=".8"
            d="M497 93L778 91L598 95ZM624 99L700 97L675 100ZM705 96L886 94L763 97ZM534 102L610 101L576 104ZM588 107L684 105L620 108ZM678 112L730 110L699 113ZM480 119L581 116L547 119ZM550 128L626 125L607 128ZM730 131L817 128L769 132Z"
          />
          <path
            opacity=".32"
            d="M288 105L508 104L370 107ZM345 136L509 133L432 137ZM634 144L703 141L660 145ZM815 119L957 116L873 120ZM841 151L988 148L905 153ZM533 160L638 157L586 161Z"
          />
        </g>
        <g fill="var(--wall)">
          <path d="M945 86V79L954 75L963 79V82H970V72L983 66L997 73V85H1014V70H1033V76H1070V85H1200V104L850 96L813 94V91Z" />
          <path fill="var(--window)" d="M976 75H980V80H976ZM983 75H987V80H983Z" />
          <path d="M879 94V67H881V94ZM945 94V52H948V94ZM1040 93V27H1044V93ZM1175 94V2H1180V94Z" />
          <g stroke="var(--wall)" fill="none">
            <path strokeWidth="2" d="M874 71H885M936 57H956M1028 34H1056M1157 11H1197M1032 42H1052" />
            <path d="M823 84Q852 83 880 70Q915 74 946 56Q991 59 1042 33Q1112 42 1177 10L1200 13M880 74Q915 78 946 60Q991 64 1042 41Q1112 51 1177 18L1200 21" />
          </g>
          <path opacity=".38" d="M833 99L1200 106V131L1086 119L1135 118L1002 110L1086 109Z" />
          <path d="M1200 108L992 126V131L1200 152Z" />
          <path fill="var(--edge)" d="M989 125L1200 106V110L989 127Z" />
        </g>
      </svg>
    </div>
  )
}

export function Landscape({ chapter }: { chapter: string }) {
  return (
    <svg className="cut" data-landscape={chapter} aria-hidden viewBox="0 0 260 44" preserveAspectRatio="none">
      {chapter === 'DREAM' ? (
        <>
          <path
            fill="var(--edge)"
            opacity=".8"
            d="M8 36L78 29Q95 20 111 23Q130 5 150 13Q184 -10 204 14Q227 10 232 25L260 30V44H0Z"
          />
          <path fill="var(--ridge)" opacity=".5" d="M0 41L118 40L205 34L260 38V44H0Z" />
        </>
      ) : chapter === 'SUMMER' ? (
        <>
          <path fill="currentColor" opacity=".38" d="M0 29L31 21L48 23L105 8L173 26L210 15L260 24V44H0Z" />
          <path fill="currentColor" opacity=".75" d="M0 22L51 32L91 28L129 35L207 23L232 26L260 18V44H0Z" />
        </>
      ) : chapter === 'AIR' ? (
        <>
          <path fill="var(--sea)" d="M0 13H260V44H0Z" />
          <path fill="var(--edge)" d="M42 19L154 17L91 20ZM93 25L134 23L125 25ZM174 17L214 16L190 18Z" />
          <path fill="var(--wall)" d="M0 18L54 26L87 39L141 44H0ZM190 44L215 34L239 32L260 24V44Z" />
        </>
      ) : (
        <>
          <circle cx="169" cy="35" r="14" fill="var(--edge)" />
          <path fill="var(--ridge)" opacity=".6" d="M0 33H260V44H0Z" />
          <path fill="var(--edge)" d="M0 33L260 32V34ZM150 37L189 36L160 39Z" />
        </>
      )}
    </svg>
  )
}
