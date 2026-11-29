$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$temp = Join-Path $PSScriptRoot 'sample-parts'
[void][IO.Directory]::CreateDirectory($temp)
try {
    $lines = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'sample-lines.txt')
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $speaker.SetOutputToWaveFile((Join-Path $temp "$i.wav"))
        $speaker.Speak($lines[$i])
        $speaker.SetOutputToNull()
    }
    python (Join-Path $PSScriptRoot 'join_sample.py')
    if ($LASTEXITCODE -ne 0) { throw 'Could not assemble audio' }
    $speaker.SetOutputToWaveFile((Join-Path $PSScriptRoot 'laterality-correction-v1.wav'))
    $speaker.Speak('Correction: the right side.')
    $speaker.SetOutputToNull()
}
finally {
    $speaker.Dispose()
    if ([IO.Path]::GetFullPath($temp) -eq (Join-Path $PSScriptRoot 'sample-parts')) {
        Remove-Item -LiteralPath $temp -Recurse -Force
    }
}
