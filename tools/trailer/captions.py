"""SubRip timing for the film and its excerpts, on the same dialogue clock."""

def stamp(t):
    u=round(t*1000)
    return f'{u//3600000:02d}:{u//60000%60:02d}:{u//1000%60:02d},{u%1000:03d}'

def subtitles(lines,start=0,stop=float('inf')):
    cues=[]
    for q in lines:
        a=max(start,q['start'])
        b=min(stop,q['end']+.057)
        if a<b:
            cues.append(f"{len(cues)+1}\n{stamp(a-start)} --> {stamp(b-start)}\n{q['line']}\n")
    return '\n'.join(cues)
